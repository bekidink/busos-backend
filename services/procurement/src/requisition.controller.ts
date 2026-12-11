import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { RequisitionService } from './requisition.service.js';
import { CreateRequisitionDto } from './requisition.dto.js';

/** Internal "I'd like to buy this" request, before any supplier/PO commitment exists.
 * Any staff member can create/submit one (broad roles, same set as SupplierController's
 * create); only OWNER/ADMIN can approve or reject - the actual spending authority. */
@ApiBearerAuth()
@ApiTags('requisitions')
@Controller('requisitions')
export class RequisitionController {
  constructor(private readonly requisitions: RequisitionService) {}

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Post()
  create(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateRequisitionDto) {
    return this.requisitions.create(tenantId, user.userId, dto);
  }

  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('status') status?: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED',
  ) {
    return this.requisitions.list(tenantId, { status });
  }

  @Get(':id')
  getOne(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.requisitions.getRequisition(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Patch(':id/submit')
  submit(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.requisitions.submit(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/approve')
  approve(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.requisitions.approve(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/reject')
  reject(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.requisitions.reject(tenantId, id);
  }
}
