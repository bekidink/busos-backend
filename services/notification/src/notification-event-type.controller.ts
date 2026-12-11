import { BadRequestException, Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from './notification-event-type.js';
import { NotificationEventTypeService } from './notification-event-type.service.js';
import { UpdateEventTypeDto } from './notification.dto.js';

@ApiBearerAuth()
@ApiTags('notification-event-types')
@Controller('notification-event-types')
export class NotificationEventTypeController {
  constructor(private readonly eventTypeService: NotificationEventTypeService) {}

  /** The full catalog for the caller's tenant, each with its current enabled/disabled state. */
  @Get()
  list(@CurrentTenantId() tenantId: string) {
    return this.eventTypeService.list(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':type')
  update(@CurrentTenantId() tenantId: string, @Param('type') type: string, @Body() dto: UpdateEventTypeDto) {
    if (!NOTIFICATION_EVENT_TYPES.includes(type as NotificationEventType)) {
      throw new BadRequestException(`Unknown event type: ${type}`);
    }
    return this.eventTypeService.setEnabled(tenantId, type as NotificationEventType, dto.enabled);
  }
}
