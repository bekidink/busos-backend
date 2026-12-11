import { EVENT_SCHEMA_VERSIONS } from '@busos/contracts';
import { ArrayNotEmpty, IsArray, IsIn, IsOptional, IsString, IsUUID, IsUrl } from 'class-validator';

/** The platform's real domain-event catalog (@busos/contracts) - a subscription may only name
 * events that actually exist on the shared stream. */
export const KNOWN_EVENT_TYPES = Object.keys(EVENT_SCHEMA_VERSIONS);

const urlOptions = { require_tld: false, require_protocol: true } as const;

export class CreateWebhookSubscriptionDto {
  @IsOptional()
  @IsUUID()
  partnerCredentialId?: string;

  @IsUrl(urlOptions)
  url!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsIn(KNOWN_EVENT_TYPES, { each: true })
  eventTypes!: string[];
}

export const WEBHOOK_SUBSCRIPTION_STATUSES = ['ACTIVE', 'DISABLED'] as const;
export type WebhookSubscriptionStatusValue = (typeof WEBHOOK_SUBSCRIPTION_STATUSES)[number];

export class UpdateWebhookSubscriptionDto {
  @IsOptional()
  @IsUrl(urlOptions)
  url?: string;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsIn(KNOWN_EVENT_TYPES, { each: true })
  eventTypes?: string[];

  @IsOptional()
  @IsIn(WEBHOOK_SUBSCRIPTION_STATUSES)
  status?: WebhookSubscriptionStatusValue;
}
