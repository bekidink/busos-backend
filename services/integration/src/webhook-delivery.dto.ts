import { IsIn, IsObject, IsOptional, IsUUID } from 'class-validator';

import { KNOWN_EVENT_TYPES } from './webhook-subscription.dto.js';

export class DispatchWebhookDto {
  @IsUUID()
  tenantId!: string;

  @IsIn(KNOWN_EVENT_TYPES)
  eventType!: string;

  @IsObject()
  payload!: Record<string, unknown>;
}

export const WEBHOOK_DELIVERY_STATUSES = ['PENDING', 'DELIVERED', 'FAILED', 'EXHAUSTED'] as const;
export type WebhookDeliveryStatusValue = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

export class ListWebhookDeliveriesQueryDto {
  @IsOptional()
  @IsUUID()
  subscriptionId?: string;

  @IsOptional()
  @IsIn(WEBHOOK_DELIVERY_STATUSES)
  status?: WebhookDeliveryStatusValue;
}
