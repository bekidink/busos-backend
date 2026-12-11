import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Internal, Roles } from '@busos/common';

import { DispatchWebhookDto, ListWebhookDeliveriesQueryDto } from './webhook-delivery.dto.js';
import { WebhookDeliveryService } from './webhook-delivery.service.js';

@ApiBearerAuth()
@ApiTags('webhook-deliveries')
@Controller('webhook-deliveries')
export class WebhookDeliveryController {
  constructor(private readonly deliveries: WebhookDeliveryService) {}

  /**
   * Internal: fired by this codebase's own event-consumer pipeline when a relevant domain event
   * occurs (not wired up in this change - a natural follow-up, see the main.ts/README notes).
   */
  @Internal()
  @Post('dispatch')
  dispatch(@Body() dto: DispatchWebhookDto) {
    return this.deliveries.dispatch(dto);
  }

  /** Internal: processes any FAILED delivery whose nextRetryAt has passed. Simple polling-based
   * retry - call this periodically (e.g. from a cron) rather than running a background scheduler. */
  @Internal()
  @Post('retry-due')
  retryDue() {
    return this.deliveries.retryDue();
  }

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query() query: ListWebhookDeliveriesQueryDto,
  ) {
    return this.deliveries.list(tenantId, query);
  }
}
