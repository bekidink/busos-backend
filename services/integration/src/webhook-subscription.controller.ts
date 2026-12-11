import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { CreateWebhookSubscriptionDto, UpdateWebhookSubscriptionDto } from './webhook-subscription.dto.js';
import { WebhookSubscriptionService } from './webhook-subscription.service.js';

/** Partner-facing webhook subscriptions (which URL gets which domain events). */
@ApiBearerAuth()
@ApiTags('webhook-subscriptions')
@Controller('webhook-subscriptions')
export class WebhookSubscriptionController {
  constructor(private readonly subscriptions: WebhookSubscriptionService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreateWebhookSubscriptionDto) {
    return this.subscriptions.create(tenantId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(@CurrentTenantId() tenantId: string) {
    return this.subscriptions.list(tenantId);
  }

  /** Disable/re-enable, or update url/eventTypes. */
  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateWebhookSubscriptionDto) {
    return this.subscriptions.update(tenantId, id, dto);
  }
}
