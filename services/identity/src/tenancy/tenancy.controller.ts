import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { TenancyService } from './tenancy.service.js';
import { CreateBranchDto, CreateMembershipDto } from './tenancy.dto.js';

@ApiBearerAuth()
@ApiTags('tenancy')
@Controller()
export class TenancyController {
  constructor(private readonly tenancyService: TenancyService) {}

  @Get('tenants/current')
  getCurrentTenant(@CurrentTenantId() tenantId: string) {
    return this.tenancyService.getTenant(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('branches')
  createBranch(@CurrentTenantId() tenantId: string, @Body() dto: CreateBranchDto) {
    return this.tenancyService.createBranch(tenantId, dto);
  }

  @Get('branches')
  listBranches(@CurrentTenantId() tenantId: string) {
    return this.tenancyService.listBranches(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('memberships')
  createMembership(@CurrentTenantId() tenantId: string, @Body() dto: CreateMembershipDto) {
    return this.tenancyService.createMembership(tenantId, dto);
  }

  @Get('memberships')
  listMemberships(@CurrentTenantId() tenantId: string) {
    return this.tenancyService.listMemberships(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('memberships/:membershipId/suspend')
  suspendMembership(@CurrentTenantId() tenantId: string, @Param('membershipId') membershipId: string) {
    return this.tenancyService.suspendMembership(tenantId, membershipId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('memberships/:membershipId/reactivate')
  reactivateMembership(@CurrentTenantId() tenantId: string, @Param('membershipId') membershipId: string) {
    return this.tenancyService.reactivateMembership(tenantId, membershipId);
  }
}
