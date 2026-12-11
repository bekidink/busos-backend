import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, forbidden, type AuthUser } from '@busos/common';

import { AuthService } from '../auth/auth.service.js';
import { ProvisionTenantDto } from '../auth/auth.dto.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { AssignPlatformRoleDto, ListPlatformUsersQueryDto } from './platform.dto.js';
import { PlatformService } from './platform.service.js';

/**
 * Tenant-less platform-admin surface: onboarding, cross-tenant user search, session management
 * for any user, and the platform-role catalog/assignment. Mounted at `platform-admin` rather
 * than nesting under `/platform` - that top-level prefix is already claimed by platform-billing
 * (see the routing-table note in packages/contracts/src/modules.ts) - following the same
 * workaround payment's and kyc's own platform controllers already use.
 *
 * Every route here is gated on a *tenant-less* super-admin session (`isSuperAdmin && !tenantId`),
 * not the looser `assertSuperAdmin` tenancy.controller.ts uses elsewhere: a super-admin who also
 * carries a tenantId must log in without a tenantSlug to reach these, same reasoning payment's
 * PlatformController documents for `/platform-transactions`.
 */
@ApiBearerAuth()
@ApiTags('platform-admin')
@Controller('platform-admin')
export class PlatformController {
  constructor(
    private readonly platformService: PlatformService,
    private readonly authService: AuthService,
    private readonly sessionsService: SessionsService,
  ) {}

  @Post('tenants')
  provisionTenant(@CurrentUser() user: AuthUser, @Body() dto: ProvisionTenantDto) {
    this.assertPlatformAdmin(user);
    return this.authService.provisionTenant(dto);
  }

  @Get('users')
  listUsers(@CurrentUser() user: AuthUser, @Query() query: ListPlatformUsersQueryDto) {
    this.assertPlatformAdmin(user);
    return this.platformService.listUsers(query);
  }

  @Get('users/:userId/sessions')
  listUserSessions(@CurrentUser() user: AuthUser, @Param('userId') userId: string) {
    this.assertPlatformAdmin(user);
    return this.sessionsService.listForUser(userId);
  }

  @Get('roles')
  listRoleCatalog(@CurrentUser() user: AuthUser) {
    this.assertPlatformAdmin(user);
    return this.platformService.listRoleCatalog();
  }

  @Get('admins')
  listPlatformAdmins(@CurrentUser() user: AuthUser) {
    this.assertPlatformAdmin(user);
    return this.platformService.listPlatformAdmins();
  }

  @Patch('admins/:userId/role')
  assignPlatformRole(
    @CurrentUser() user: AuthUser,
    @Param('userId') userId: string,
    @Body() dto: AssignPlatformRoleDto,
  ) {
    this.assertPlatformAdmin(user);
    return this.platformService.assignPlatformRole(userId, dto.platformRole);
  }

  private assertPlatformAdmin(user: AuthUser) {
    if (!user.isSuperAdmin || user.tenantId) {
      throw forbidden('This action is restricted to platform administrators (no tenant membership).');
    }
  }
}
