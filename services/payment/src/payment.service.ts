import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreatePaymentDto, RefundPaymentDto } from './payment.dto.js';

@Injectable()
export class PaymentService {
  constructor(private readonly prisma: PrismaService) {}

  /** No live gateway: capture happens synchronously on creation (documented simplification). */
  createPayment(dto: CreatePaymentDto) {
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
