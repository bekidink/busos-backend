import { Body, Controller, Get, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AppError, CurrentTenantId, CurrentUser, Public, Roles, type AuthUser } from '@busos/common';
import { MEMBERSHIP_ROLES, type MembershipRole } from '@busos/contracts';

import { TenancyService } from './tenancy.service.js';
import {
  CreateBranchDto,
  CreateBrandDto,
  CreateDepartmentDto,
  CreateLegalEntityDto,
  CreateMembershipDto,
  CreateOperatorGroupDto,
  GrantPlatformManagerDto,
  UpdateBranchDto,
  UpdateBrandDto,
  UpdateDepartmentDto,
  UpdateLegalEntityDto,
  UpdateMembershipRoleDto,
  UpdateOperatorGroupDto,
  UpdateRolePermissionsDto,
  UpdateTenantStatusDto,
} from './tenancy.dto.js';

@ApiBearerAuth()
@ApiTags('tenancy')
@Controller()
export class TenancyController {
  constructor(private readonly tenancyService: TenancyService) {}

  /** Public operator directory for the passenger booking site's landing page. */
  @Public()
  @Get('tenants')
  listPublicTenants() {
    return this.tenancyService.listPublicTenants();
  }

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

  @Roles('OWNER', 'ADMIN')
  @Patch('memberships/:membershipId/role')
  updateMembershipRole(
    @CurrentTenantId() tenantId: string,
    @Param('membershipId') membershipId: string,
    @Body() dto: UpdateMembershipRoleDto,
  ) {
    return this.tenancyService.updateMembershipRole(tenantId, membershipId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('branches/:branchId')
  updateBranch(@CurrentTenantId() tenantId: string, @Param('branchId') branchId: string, @Body() dto: UpdateBranchDto) {
    return this.tenancyService.updateBranch(tenantId, branchId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('branches/:branchId/deactivate')
  deactivateBranch(@CurrentTenantId() tenantId: string, @Param('branchId') branchId: string) {
    return this.tenancyService.setBranchActive(tenantId, branchId, false);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('branches/:branchId/reactivate')
  reactivateBranch(@CurrentTenantId() tenantId: string, @Param('branchId') branchId: string) {
    return this.tenancyService.setBranchActive(tenantId, branchId, true);
  }

  // ---- Organizational reference data: operator groups, legal entities, brands, departments ----
  // Plain tenant-scoped CRUD reference data, same pattern (and role gating) as branches above.

  @Roles('OWNER', 'ADMIN')
  @Post('operator-groups')
  createOperatorGroup(@CurrentTenantId() tenantId: string, @Body() dto: CreateOperatorGroupDto) {
    return this.tenancyService.createOperatorGroup(tenantId, dto);
  }

  @Get('operator-groups')
  listOperatorGroups(@CurrentTenantId() tenantId: string) {
    return this.tenancyService.listOperatorGroups(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('operator-groups/:operatorGroupId')
  updateOperatorGroup(
    @CurrentTenantId() tenantId: string,
    @Param('operatorGroupId') operatorGroupId: string,
    @Body() dto: UpdateOperatorGroupDto,
  ) {
    return this.tenancyService.updateOperatorGroup(tenantId, operatorGroupId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('legal-entities')
  createLegalEntity(@CurrentTenantId() tenantId: string, @Body() dto: CreateLegalEntityDto) {
    return this.tenancyService.createLegalEntity(tenantId, dto);
  }

  @Get('legal-entities')
  listLegalEntities(@CurrentTenantId() tenantId: string) {
    return this.tenancyService.listLegalEntities(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('legal-entities/:legalEntityId')
  updateLegalEntity(
    @CurrentTenantId() tenantId: string,
    @Param('legalEntityId') legalEntityId: string,
    @Body() dto: UpdateLegalEntityDto,
  ) {
    return this.tenancyService.updateLegalEntity(tenantId, legalEntityId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('brands')
  createBrand(@CurrentTenantId() tenantId: string, @Body() dto: CreateBrandDto) {
    return this.tenancyService.createBrand(tenantId, dto);
  }

  @Get('brands')
  listBrands(@CurrentTenantId() tenantId: string) {
    return this.tenancyService.listBrands(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('brands/:brandId')
  updateBrand(@CurrentTenantId() tenantId: string, @Param('brandId') brandId: string, @Body() dto: UpdateBrandDto) {
    return this.tenancyService.updateBrand(tenantId, brandId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('departments')
  createDepartment(@CurrentTenantId() tenantId: string, @Body() dto: CreateDepartmentDto) {
    return this.tenancyService.createDepartment(tenantId, dto);
  }

  @Get('departments')
  listDepartments(@CurrentTenantId() tenantId: string) {
    return this.tenancyService.listDepartments(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('departments/:departmentId')
  updateDepartment(
    @CurrentTenantId() tenantId: string,
    @Param('departmentId') departmentId: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.tenancyService.updateDepartment(tenantId, departmentId, dto);
  }

  // ---- Platform/super-admin: cross-tenant, no @CurrentTenantId() - a super admin may
  // have no tenant membership at all, and these operate across every tenant by design.
  // Gated by manually checking isSuperAdmin rather than @Roles(), since @Roles() with
  // no tenant role set would just fall through to "any authenticated staff user".
  // Nested under the already gateway-routed `tenants` prefix rather than a new
  // `platform` prefix, since the gateway only proxies known top-level path prefixes
  // and adding one is outside this service's scope.

  @Get('tenants/all')
  listAllTenants(@CurrentUser() user: AuthUser) {
    this.tenancyService.assertSuperAdmin(user);
    return this.tenancyService.listAllTenants();
  }

  @Patch('tenants/:tenantId/status')
  updateTenantStatus(@CurrentUser() user: AuthUser, @Param('tenantId') tenantId: string, @Body() dto: UpdateTenantStatusDto) {
    this.tenancyService.assertSuperAdmin(user);
    return this.tenancyService.updateTenantStatus(tenantId, dto);
  }

  @Get('tenants/managers')
  listPlatformManagers(@CurrentUser() user: AuthUser) {
    this.tenancyService.assertSuperAdmin(user);
    return this.tenancyService.listPlatformManagers();
  }

  @Post('tenants/managers')
  grantPlatformManager(@CurrentUser() user: AuthUser, @Body() dto: GrantPlatformManagerDto) {
    this.tenancyService.assertSuperAdmin(user);
    return this.tenancyService.grantPlatformManager(dto);
  }

  @Patch('tenants/managers/:userId/revoke')
  revokePlatformManager(@CurrentUser() user: AuthUser, @Param('userId') userId: string) {
    this.tenancyService.assertSuperAdmin(user);
    return this.tenancyService.revokePlatformManager(user, userId);
  }

  // ---- Tenant-customizable role permissions ----
  // Nested under the already-routed `memberships` prefix for the same gateway-routing-avoidance
  // reason as the platform-manager routes above are nested under `tenants`.

  @Roles('OWNER', 'ADMIN')
  @Get('memberships/role-permissions')
  getRolePermissions(@CurrentTenantId() tenantId: string) {
    return this.tenancyService.getRolePermissions(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('memberships/role-permissions/:role')
  updateRolePermissions(
    @CurrentTenantId() tenantId: string,
    @Param('role') role: string,
    @Body() dto: UpdateRolePermissionsDto,
  ) {
    if (!MEMBERSHIP_ROLES.includes(role as MembershipRole)) {
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        'invalid_role',
        `"${role}" is not a valid membership role. Expected one of: ${MEMBERSHIP_ROLES.join(', ')}.`,
      );
    }
    return this.tenancyService.updateRolePermissions(tenantId, role as MembershipRole, dto);
  }
}
