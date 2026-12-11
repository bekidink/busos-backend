import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Internal } from '@busos/common';

import { ListNotificationEventsQueryDto, PublishEventDto } from './notification.dto.js';
import { NotificationService } from './notification.service.js';

@ApiBearerAuth()
@ApiTags('notifications')
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  /** Legacy channel-send log (SMS/EMAIL), kept at its original path - see `GET /notifications` below for the new event history. */
  @Get('logs')
  listLogs(@CurrentTenantId() tenantId: string) {
    return this.notificationService.listLogs(tenantId);
  }

  /** Tenant-scoped history of real-time management events, for an admin UI's "recent events" view. */
  @Get()
  listEvents(@CurrentTenantId() tenantId: string, @Query() query: ListNotificationEventsQueryDto) {
    return this.notificationService.listEvents(tenantId, query);
  }

  /**
   * Integration point for other services: push a management event to a tenant's connected
   * clients over the websocket gateway (or to one user's sockets, when `userId` is given).
   * Requires a service-to-service token (any calling service is accepted), not a staff/guest token.
   */
  @Internal()
  @Post('publish')
  publish(@Body() dto: PublishEventDto) {
    return this.notificationService.publish(dto.tenantId, dto.eventType, dto.payload, dto.userId);
  }
}
