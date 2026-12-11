import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from '@busos/common';
import { IsBoolean, IsDateString, IsIn, IsObject, IsOptional, IsUUID } from 'class-validator';

import { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from './notification-event-type.js';

export class UpdateEventTypeDto {
  @IsBoolean()
  enabled!: boolean;
}

export class PublishEventDto {
  @IsUUID()
  tenantId!: string;

  @IsIn(NOTIFICATION_EVENT_TYPES)
  eventType!: NotificationEventType;

  @IsObject()
  payload!: object;

  /** When given, the event is pushed only to this user's socket(s), not the whole tenant room. */
  @IsOptional()
  @IsUUID()
  userId?: string;
}

export class ListNotificationEventsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: NOTIFICATION_EVENT_TYPES })
  @IsOptional()
  @IsIn(NOTIFICATION_EVENT_TYPES)
  eventType?: NotificationEventType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;
}
