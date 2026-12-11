import { Injectable } from '@nestjs/common';
import { badRequest, notFound, serviceUrl } from '@busos/common';

import { env } from './config.js';
import { PrismaService } from './prisma.service.js';
import { PaymentGatewayService } from './gateway.service.js';
import type { CreatePaymentDto, RefundPaymentDto } from './payment.dto.js';

@Injectable()
export class PaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGatewayService,
  ) {}

  /** CASH is captured on the spot (there's nothing to call out to). TELEBIRR/CARD go through the gateway and its signed webhook. */
  async createPayment(dto: CreatePaymentDto) {
    if (dto.method === 'CASH') {
      return this.prisma.payment.create({
        data: {
          tenantId: dto.tenantId,
          bookingId: dto.bookingId,
          tripId: dto.tripId,
          branchId: dto.branchId,
          amountCents: dto.amountCents,
          method: dto.method,
          reference: dto.reference,
          status: 'CAPTURED',
          capturedAt: new Date(),
        },
      });
    }

    const gatewayReference = this.gateway.newGatewayReference();
    const payment = await this.prisma.payment.create({
      data: {
        tenantId: dto.tenantId,
        bookingId: dto.bookingId,
        tripId: dto.tripId,
        branchId: dto.branchId,
        amountCents: dto.amountCents,
        method: dto.method,
        reference: dto.reference,
        gatewayReference,
        status: 'PENDING',
      },
    });
    await this.gateway.settle(gatewayReference, dto.amountCents);
    return this.prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
  }

  async refundPayment(paymentId: string, dto: RefundPaymentDto) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw notFound('Payment');
    if (payment.status !== 'CAPTURED') {
      throw badRequest('not_refundable', `Payment is ${payment.status.toLowerCase()} and cannot be refunded.`);
    }
    return this.prisma.payment.update({
      where: { id: paymentId },
      data: { status: 'REFUNDED', refundedAt: new Date(), refundReason: dto.reason },
    });
  }

  listForBooking(bookingId: string) {
    return this.prisma.payment.findMany({ where: { bookingId }, orderBy: { createdAt: 'desc' } });
  }

  /**
   * Resolves a `tenantSlug` to Payment's own `tenantId` for the platform admin's benefit,
   * by forwarding their own (already-verified, tenant-less-superadmin) bearer token to
   * Identity's `tenants/all` - which is already gated the same way. Avoids adding a new
   * internal/service-to-service endpoint to Identity, which is out of scope for this change.
   * Returns null if no tenant has that slug.
   */
  async resolveTenantIdBySlug(authorization: string, tenantSlug: string): Promise<string | null> {
    let res: Response;
    try {
      res = await fetch(`${serviceUrl(env.IDENTITY_URL)}/api/v1/tenants/all`, {
        headers: { authorization },
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      throw badRequest('tenant_lookup_failed', 'Could not reach the identity service to resolve tenantSlug.');
    }
    if (!res.ok) throw badRequest('tenant_lookup_failed', 'Could not resolve tenantSlug via the identity service.');
    const tenants = (await res.json()) as Array<{ id: string; slug: string }>;
    return tenants.find((t) => t.slug === tenantSlug)?.id ?? null;
  }

  /** Cross-tenant transactions view for platform admins (see PlatformController for the auth gate). */
  async listPlatformTransactions(
    filters: { tenantId?: string; status?: string; method?: string; dateFrom?: string; dateTo?: string },
    page: { skip: number; take: number },
  ) {
    const where = {
      ...(filters.tenantId ? { tenantId: filters.tenantId } : {}),
      ...(filters.status ? { status: filters.status as never } : {}),
      ...(filters.method ? { method: filters.method as never } : {}),
      ...(filters.dateFrom || filters.dateTo
        ? {
            createdAt: {
              ...(filters.dateFrom ? { gte: new Date(filters.dateFrom) } : {}),
              ...(filters.dateTo ? { lte: new Date(filters.dateTo) } : {}),
            },
          }
        : {}),
    };
    const [items, agg] = await Promise.all([
      this.prisma.payment.findMany({ where, orderBy: { createdAt: 'desc' }, skip: page.skip, take: page.take }),
      this.prisma.payment.aggregate({ where, _count: { _all: true }, _sum: { amountCents: true } }),
    ]);
    return { items, total: agg._count._all, totalAmountCents: agg._sum.amountCents ?? 0 };
  }

  /** Internal, read-only payment records for finance's cash-reconciliation or trip settlement. */
  async listForReconciliation(filters: { tenantId: string; branchId?: string; tripId?: string; from?: string; to?: string; method?: string }) {
    return this.prisma.payment.findMany({
      where: {
        tenantId: filters.tenantId,
        status: 'CAPTURED',
        ...(filters.branchId ? { branchId: filters.branchId } : {}),
        ...(filters.tripId ? { tripId: filters.tripId } : {}),
        ...(filters.method ? { method: filters.method as never } : {}),
        ...(filters.from || filters.to
          ? { capturedAt: { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) } }
          : {}),
      },
    });
  }
}
