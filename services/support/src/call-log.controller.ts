import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { CallLogService } from './call-log.service.js';
import { CreateCallLogDto } from './call-log.dto.js';

@ApiBearerAuth()
@ApiTags('call-logs')
@Controller('call-logs')
export class CallLogController {
  constructor(private readonly callLogService: CallLogService) {}

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Post()
  create(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateCallLogDto) {
    return this.callLogService.create(tenantId, user.userId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('customerContact') customerContact?: string,
    @Query('relatedTicketId') relatedTicketId?: string,
  ) {
    return this.callLogService.list(tenantId, { customerContact, relatedTicketId });
  }
}
