import { randomUUID } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { env } from './config.js';
import { PrismaService } from './prisma.service.js';
import { signWebhookPayload, verifyWebhookSignature } from './webhook-signature.js';

export interface GatewayWebhookPayload {
  gatewayReference: string;
  amountCents: number;
  outcome: 'SUCCESS' | 'FAILED';
}

/**
 * Stands in for an actual Telebirr/card processor integration. No live
 * credentials exist in this environment, so `settle` doesn't make a real
 * outbound HTTP call - but the signature verification and status transition
 * in `handleWebhook` below are exactly what a real webhook handler needs, and
 * a real gateway client can replace `settle`'s body without touching
 * `handleWebhook` or the public webhook route at all.
 */
@Injectable()
export class PaymentGatewayService {
  private readonly logger = new Logger('PaymentGatewayService');

  constructor(private readonly prisma: PrismaService) {}

  newGatewayReference() {
    return `GW-${randomUUID()}`;
  }

  /** Simulates the round trip to the gateway and its asynchronous webhook callback, signed the same way a real one would be. */
  async settle(gatewayReference: string, amountCents: number) {
    const payload: GatewayWebhookPayload = { gatewayReference, amountCents, outcome: 'SUCCESS' };
    const signature = signWebhookPayload(env.TELEBIRR_WEBHOOK_SECRET, payload);
    await this.handleWebhook(payload, signature);
  }

  async handleWebhook(payload: GatewayWebhookPayload, signature: string) {
    if (!verifyWebhookSignature(env.TELEBIRR_WEBHOOK_SECRET, payload, signature)) {
      throw badRequest('invalid_signature', 'Webhook signature verification failed.');
    }

    // Additive, new-flow-only: if this callback's reference also matches a PaymentAttempt
    // (recorded via POST /payment-intents/:id/attempts), update it too. Runs alongside - never
    // instead of - the unconditional legacy Payment lookup/update below, which must behave
    // exactly as it did before this was added. Deliberately swallows and logs any error instead
    // of throwing, so it can never block, alter or fail the existing webhook response.
    await this.tryUpdateMatchingAttempt(payload).catch((error) => {
      this.logger.error(
        `[payment-intents] Failed to update PaymentAttempt for gatewayReference=${payload.gatewayReference}: ` +
          (error instanceof Error ? (error.stack ?? error.message) : String(error)),
      );
    });

    const payment = await this.prisma.payment.findUnique({ where: { gatewayReference: payload.gatewayReference } });
    if (!payment) throw notFound('Payment');
    if (payment.status !== 'PENDING') {
      this.logger.warn(`Webhook for ${payload.gatewayReference} arrived but payment is already ${payment.status} - ignoring.`);
      return payment;
    }
    if (payment.amountCents !== payload.amountCents) {
      throw badRequest('amount_mismatch', 'Webhook amount does not match the payment it references.');
    }
    return this.prisma.payment.update({
      where: { id: payment.id },
      data:
        payload.outcome === 'SUCCESS' ? { status: 'CAPTURED', capturedAt: new Date() } : { status: 'FAILED' },
    });
  }

  /**
   * New-flow-only companion to the legacy lookup above: matches the callback's reference against
   * a PaymentAttempt.providerReference (set via POST /payment-intents/:id/attempts) rather than
   * Payment.gatewayReference, and updates that attempt (and its parent intent) instead. No-ops if
   * nothing matches - most webhooks today are still for legacy payments, which never populate
   * PaymentAttempt at all.
   */
  private async tryUpdateMatchingAttempt(payload: GatewayWebhookPayload) {
    const attempt = await this.prisma.paymentAttempt.findFirst({
      where: { providerReference: payload.gatewayReference },
      orderBy: { attemptedAt: 'desc' },
    });
    if (!attempt) return;
    if (attempt.status !== 'PENDING') {
      this.logger.warn(
        `[payment-intents] Webhook for ${payload.gatewayReference} arrived but attempt ${attempt.id} is already ${attempt.status} - ignoring.`,
      );
      return;
    }

    const nextStatus = payload.outcome === 'SUCCESS' ? 'SUCCEEDED' : 'FAILED';
    await this.prisma.paymentAttempt.update({
      where: { id: attempt.id },
      data: { status: nextStatus, respondedAt: new Date() },
    });
    await this.prisma.paymentIntent.update({
      where: { id: attempt.paymentIntentId },
      data: { status: nextStatus },
    });
  }
}
