import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, CurrentUser, badRequest, type AuthUser } from '@busos/common';

import { NoShowService } from './no-show.service.js';
import { CreateNoShowReportDto, type NoShowReportedByValue } from './no-show.dto.js';

/**
 * No-show reporting: its own small module rather than bolted onto
 * SupportTicket - a no-show is a one-shot structured incident record (trip,
 * who reported it, optional reason), not a conversation thread, so it
 * doesn't need SupportMessage-style replies, status, assignment or priority.
 */
@ApiBearerAuth()
@ApiTags('no-show-reports')
@Controller('no-show-reports')
export class NoShowController {
  constructor(private readonly noShowService: NoShowService) {}

  @AllowGuest()
  @Post()
  create(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateNoShowReportDto) {
    return this.noShowService.createReport(tenantId, user, dto);
  }

  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('tripId') tripId?: string,
    @Query('reportedBy') reportedBy?: NoShowReportedByValue,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const parsedFrom = from ? new Date(from) : undefined;
    const parsedTo = to ? new Date(to) : undefined;
    if ((from && Number.isNaN(parsedFrom?.getTime())) || (to && Number.isNaN(parsedTo?.getTime()))) {
      throw badRequest('invalid_date', 'from/to must be valid ISO date strings.');
    }
    return this.noShowService.list(tenantId, { tripId, reportedBy, from: parsedFrom, to: parsedTo });
  }
}
