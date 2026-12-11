import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { ApprovalRequestService } from './approval-request.service.js';
import { DecideApprovalRequestDto, type ApprovalStatusValue } from './approval-request.dto.js';

/**
 * Staff-facing queue for the "four-eyes" approval workflow: OWNER/ADMIN see what's pending and
 * decide it. Creating a request and the requesting-service's own outcome poll are internal-only
 * (see internal.controller.ts) - end users never open one directly, only another service does,
 * on their behalf (e.g. booking opening one for a large refund).
 */
@ApiBearerAuth()
@ApiTags('approval-requests')
@Controller('approval-requests')
export class ApprovalRequestController {
  constructor(private readonly approvalRequests: ApprovalRequestService) {}

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('status') status?: ApprovalStatusValue,
    @Query('requestType') requestType?: string,
  ) {
    return this.approvalRequests.list(tenantId, { status, requestType });
  }

  @Roles('OWNER', 'ADMIN')
  @Get(':id')
  findOne(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.approvalRequests.findOne(tenantId, id);
  }

  /**
   * Hard rule with no exception, enforced in the service: the decider can never be the
   * requester (403 self_approval_not_allowed) - see ApprovalRequestService.decide. Can only be
   * called once per request (409 if already decided).
   */
  @Roles('OWNER', 'ADMIN')
  @Patch(':id/decide')
  decide(
    @CurrentTenantId() tenantId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: DecideApprovalRequestDto,
  ) {
    return this.approvalRequests.decide(tenantId, id, user.userId, dto);
  }
}
