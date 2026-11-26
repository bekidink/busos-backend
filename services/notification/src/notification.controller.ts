import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId } from '@busos/common';

import { NotificationService } from './notification.service.js';

@ApiBearerAuth()
@ApiTags('notifications')
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  listLogs(@CurrentTenantId() tenantId: string) {
    return this.notificationService.listLogs(tenantId);
  }
}
