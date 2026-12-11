import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type {
  CreateChargebackDto,
  CreatePaymentIntentDto,
  RecordPaymentAttemptDto,
  UpdateChargebackDto,
} from './payment-intent.dto.js';

// Matches a run of 13-19 digits (optionally space/dash separated) - the common shape of a PAN.
// Cheap and deliberately not exhaustive; see schema.prisma's note on PaymentAttempt.rawResponseSnapshot.
const CARD_NUMBER_LIKE = /\b(?:\d[ -]*){13,19}\b/;

function redactCardLikeStrings(value: unknown): unknown {
  if (typeof value === 'string') return CARD_NUMBER_LIKE.test(value) ? '[redacted]' : value;
  if (Array.isArray(value)) return value.map(redactCardLikeStrings);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, redactCardLikeStrings(v)]));
  }
  return value;
}

/**
 * PaymentIntent/PaymentAttempt/Chargeback - new, parallel models alongside the legacy flat
 * Payment (see payment.service.ts, which this file never reads from except for a read-only
 * existence check when a Chargeback references a legacy payment). Nothing here changes how a
 * Payment is created, captured, refunded or listed.
 */
@Injectable()
export class PaymentIntentService {
  constructor(private readonly prisma: PrismaService) {}

  async createIntent(tenantId: string, dto: CreatePaymentIntentDto) {
    // Idempotent per tenant: a retried create with the same key returns the original intent
    // instead of erroring or creating a duplicate.
    const existing = await this.prisma.paymentIntent.findUnique({
      where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: dto.idempotencyKey } },
    });
    if (existing) return existing;

    return this.prisma.paymentIntent.create({
      data: {
        tenantId,
        bookingId: dto.bookingId,
        amountCents: dto.amountCents,
        currency: dto.currency,
        idempotencyKey: dto.idempotencyKey,
      },
    });
  }

  async getIntent(tenantId: string, id: string) {
    const intent = await this.prisma.paymentIntent.findFirst({
      where: { id, tenantId },
      include: { attempts: { orderBy: { attemptedAt: 'desc' } } },
    });
    if (!intent) throw notFound('PaymentIntent');
    return intent;
  }

  /**
   * Records a new attempt against an intent.
   *
   * This deliberately does NOT delegate to PaymentService.createPayment() (the existing
   * provider-call path): that method requires a `bookingId` *and* a `tripId` (see
   * CreatePaymentDto), neither of which a PaymentIntent is guaranteed to carry, and calling it
   * here would also create a second, parallel legacy Payment row per attempt - duplicating data
   * between the old and new models instead of keeping them genuinely parallel. Full
   * provider-call delegation (reusing PaymentGatewayService.settle() against an attempt instead
   * of a legacy Payment) is a reasonable follow-up once that service no longer assumes a Payment
   * row exists. For now this is a standalone record of the attempt and its outcome; the legacy
   * createPayment/gateway flow is completely untouched.
   */
  async recordAttempt(tenantId: string, intentId: string, dto: RecordPaymentAttemptDto) {
    const intent = await this.prisma.paymentIntent.findFirst({ where: { id: intentId, tenantId } });
    if (!intent) throw notFound('PaymentIntent');

    const status = dto.status ?? 'PENDING';
    const attempt = await this.prisma.paymentAttempt.create({
      data: {
        paymentIntentId: intent.id,
        provider: dto.provider,
        providerReference: dto.providerReference,
        status,
        rawResponseSnapshot: dto.rawResponseSnapshot ? (redactCardLikeStrings(dto.rawResponseSnapshot) as object) : undefined,
        respondedAt: status === 'PENDING' ? null : new Date(),
      },
    });

    const nextIntentStatus: 'SUCCEEDED' | 'FAILED' | undefined =
      status === 'SUCCEEDED' ? 'SUCCEEDED' : status === 'FAILED' || status === 'TIMED_OUT' ? 'FAILED' : undefined;
    if (nextIntentStatus) {
      await this.prisma.paymentIntent.update({ where: { id: intent.id }, data: { status: nextIntentStatus } });
    }

    return attempt;
  }

  async createChargeback(tenantId: string, dto: CreateChargebackDto) {
    if (Boolean(dto.paymentIntentId) === Boolean(dto.legacyPaymentId)) {
      throw badRequest('chargeback_reference_required', 'Provide exactly one of paymentIntentId or legacyPaymentId.');
    }
    if (dto.paymentIntentId) {
      const intent = await this.prisma.paymentIntent.findFirst({ where: { id: dto.paymentIntentId, tenantId } });
      if (!intent) throw notFound('PaymentIntent');
    }
    if (dto.legacyPaymentId) {
      // Read-only existence check against the legacy Payment table - never writes to it.
      const payment = await this.prisma.payment.findFirst({ where: { id: dto.legacyPaymentId, tenantId } });
      if (!payment) throw notFound('Payment');
    }
    return this.prisma.chargeback.create({
      data: {
        tenantId,
        paymentIntentId: dto.paymentIntentId,
        legacyPaymentId: dto.legacyPaymentId,
        reason: dto.reason,
        amountCents: dto.amountCents,
      },
    });
  }

  listChargebacks(tenantId: string, filters: { status?: string } = {}) {
    return this.prisma.chargeback.findMany({
      where: { tenantId, ...(filters.status ? { status: filters.status as never } : {}) },
      orderBy: { openedAt: 'desc' },
    });
  }

  async updateChargeback(tenantId: string, id: string, dto: UpdateChargebackDto) {
    const chargeback = await this.prisma.chargeback.findFirst({ where: { id, tenantId } });
    if (!chargeback) throw notFound('Chargeback');
    const resolvesNow = dto.status === 'WON' || dto.status === 'LOST';
    return this.prisma.chargeback.update({
      where: { id },
      data: {
        status: dto.status,
        resolvedAt: dto.resolvedAt ? new Date(dto.resolvedAt) : resolvesNow ? new Date() : chargeback.resolvedAt,
      },
    });
  }
}
