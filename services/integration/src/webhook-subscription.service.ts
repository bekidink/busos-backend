import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import type { CreateWebhookSubscriptionDto, UpdateWebhookSubscriptionDto } from './webhook-subscription.dto.js';
import { PrismaService } from './prisma.service.js';

const SIGNING_SECRET_BYTES = 32;

const LISTING_SELECT = {
  id: true,
  tenantId: true,
  partnerCredentialId: true,
  url: true,
  eventTypes: true,
  status: true,
  createdAt: true,
} as const;

@Injectable()
export class WebhookSubscriptionService {
  constructor(private readonly prisma: PrismaService) {}

  /** signingSecret is generated here and returned once in the creation response, exactly like
   * the partner API key - WebhookDeliveryService reads it back internally to HMAC-sign deliveries,
   * but it's never included in list()'s output again. */
  async create(tenantId: string, dto: CreateWebhookSubscriptionDto) {
    if (dto.partnerCredentialId) {
      const credential = await this.prisma.partnerCredential.findFirst({
        where: { id: dto.partnerCredentialId, tenantId },
      });
      if (!credential) throw badRequest('invalid_partner_credential', 'partnerCredentialId does not belong to this tenant.');
    }

    const signingSecret = randomBytes(SIGNING_SECRET_BYTES).toString('base64url');

    const subscription = await this.prisma.webhookSubscription.create({
      data: {
        tenantId,
        partnerCredentialId: dto.partnerCredentialId ?? null,
        url: dto.url,
        eventTypes: dto.eventTypes,
        signingSecret,
      },
    });

    return { ...subscription };
  }

  list(tenantId: string) {
    return this.prisma.webhookSubscription.findMany({
      where: { tenantId },
      select: LISTING_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(tenantId: string, id: string, dto: UpdateWebhookSubscriptionDto) {
    const subscription = await this.prisma.webhookSubscription.findFirst({ where: { id, tenantId } });
    if (!subscription) throw notFound('Webhook subscription');

    return this.prisma.webhookSubscription.update({
      where: { id },
      data: {
        url: dto.url ?? undefined,
        eventTypes: dto.eventTypes ?? undefined,
        status: dto.status ?? undefined,
      },
      select: LISTING_SELECT,
    });
  }

  /** Used by WebhookDeliveryService.dispatch: every ACTIVE subscription for this tenant that
   * subscribes to this event type. */
  findActiveForEvent(tenantId: string, eventType: string) {
    return this.prisma.webhookSubscription.findMany({
      where: { tenantId, status: 'ACTIVE', eventTypes: { has: eventType } },
    });
  }

  findById(id: string) {
    return this.prisma.webhookSubscription.findUnique({ where: { id } });
  }
}
