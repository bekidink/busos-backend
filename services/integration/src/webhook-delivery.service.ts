import { createHmac } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';

import type { DispatchWebhookDto, ListWebhookDeliveriesQueryDto } from './webhook-delivery.dto.js';
import type { Prisma } from './generated/prisma/client.js';
import type { WebhookSubscriptionModel } from './generated/prisma/models.js';
import { PrismaService } from './prisma.service.js';
import { WebhookSubscriptionService } from './webhook-subscription.service.js';

/** Exponential backoff in minutes, indexed by attempt number (1st retry, 2nd retry, 3rd retry).
 * Once a delivery has failed this many times, it moves to EXHAUSTED instead of scheduling another retry. */
const BACKOFF_MINUTES = [1, 5, 30];
const DELIVERY_TIMEOUT_MS = 5000;
const RETRY_DUE_BATCH_SIZE = 100;

@Injectable()
export class WebhookDeliveryService {
  private readonly logger = new Logger(WebhookDeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptions: WebhookSubscriptionService,
  ) {}

  /**
   * Called by this codebase's own event-consumer pipeline (not wired up in this change - see the
   * controller's doc comment) when a relevant domain event occurs. Fans the event out to every
   * ACTIVE subscription for this tenant+eventType, creating one WebhookDelivery row per match and
   * attempting an immediate HTTP POST for each.
   */
  async dispatch(dto: DispatchWebhookDto) {
    const matched = await this.subscriptions.findActiveForEvent(dto.tenantId, dto.eventType);

    const deliveries = [];
    for (const subscription of matched) {
      const delivery = await this.prisma.webhookDelivery.create({
        data: { subscriptionId: subscription.id, eventType: dto.eventType, payload: dto.payload as Prisma.InputJsonValue },
      });
      deliveries.push(await this.attempt(subscription, delivery.id, dto.eventType, dto.payload));
    }

    return { matched: matched.length, deliveries };
  }

  /** Any FAILED delivery whose nextRetryAt has passed - simple polling-based retry, no background
   * job scheduler. Call this on a schedule (e.g. a cron hitting this endpoint every minute). */
  async retryDue() {
    const due = await this.prisma.webhookDelivery.findMany({
      where: { status: 'FAILED', nextRetryAt: { lte: new Date() } },
      take: RETRY_DUE_BATCH_SIZE,
    });

    const deliveries = [];
    for (const delivery of due) {
      const subscription = await this.subscriptions.findById(delivery.subscriptionId);
      if (!subscription) continue; // orphaned row; nothing sane to retry against
      deliveries.push(await this.attempt(subscription, delivery.id, delivery.eventType, delivery.payload));
    }

    return { retried: deliveries.length, deliveries };
  }

  /** Tenant-scoped (via the subscription relation) delivery history for staff visibility. */
  list(tenantId: string, filters: ListWebhookDeliveriesQueryDto) {
    return this.prisma.webhookDelivery.findMany({
      where: {
        subscriptionId: filters.subscriptionId,
        status: filters.status,
        subscription: { tenantId },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  /** Signs the body with the subscription's signingSecret (X-Webhook-Signature: sha256=<hex>) and
   * POSTs it. On non-2xx or network error: FAILED + a backed-off nextRetryAt, or EXHAUSTED past
   * the last backoff tier - never retried synchronously within this request. */
  private async attempt(subscription: WebhookSubscriptionModel, deliveryId: string, eventType: string, payload: unknown) {
    const body = JSON.stringify({ eventType, payload });
    const signature = createHmac('sha256', subscription.signingSecret).update(body).digest('hex');

    let responseStatus: number | null = null;
    let ok = false;
    try {
      const res = await fetch(subscription.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-webhook-signature': `sha256=${signature}` },
        body,
        signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
      });
      responseStatus = res.status;
      ok = res.ok;
    } catch (error) {
      this.logger.warn(`Webhook delivery ${deliveryId} to ${subscription.url} failed: ${String(error)}`);
    }

    const existing = await this.prisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } });
    const attemptCount = existing.attemptCount + 1;
    const now = new Date();

    if (ok) {
      return this.prisma.webhookDelivery.update({
        where: { id: deliveryId },
        data: { status: 'DELIVERED', attemptCount, lastAttemptAt: now, lastResponseStatus: responseStatus, nextRetryAt: null },
      });
    }

    const backoffIndex = attemptCount - 1;
    if (backoffIndex < BACKOFF_MINUTES.length) {
      const nextRetryAt = new Date(now.getTime() + BACKOFF_MINUTES[backoffIndex]! * 60_000);
      return this.prisma.webhookDelivery.update({
        where: { id: deliveryId },
        data: { status: 'FAILED', attemptCount, lastAttemptAt: now, lastResponseStatus: responseStatus, nextRetryAt },
      });
    }

    return this.prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: { status: 'EXHAUSTED', attemptCount, lastAttemptAt: now, lastResponseStatus: responseStatus, nextRetryAt: null },
    });
  }
}
