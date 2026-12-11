import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { ApprovalRequestService } from './approval-request.service.js';
import { CreateApprovalRequestDto } from './approval-request.dto.js';

/**
 * Every route here is called by another service, never directly by a staff/end-user client -
 * kept under 'internal/' (same convention as e.g. booking/payment's own InternalController) so
 * the gateway's isInternalPath check always 404s it from outside, regardless of what's in the
 * public route table.
 */
@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly approvalRequests: ApprovalRequestService) {}

  /** Opens a PENDING request. No `allowedServices` allow-list - any service may ask for sign-off
   * on its own sensitive action, same as e.g. notification's internal routes. */
  @Internal()
  @Post('approval-requests')
  create(@Body() dto: CreateApprovalRequestDto) {
    return this.approvalRequests.create(dto);
  }

  /** Lets the requesting service poll/check a request's outcome (e.g. booking's
   * sync-approval-status endpoint - see services/booking/src/booking.service.ts). */
  @Internal()
  @Get('approval-requests/:id')
  findOne(@Param('id') id: string, @Query('tenantId') tenantId: string) {
    return this.approvalRequests.findOne(tenantId, id);
  }
}
