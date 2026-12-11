import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '@busos/common';

import { assertPlatformAdmin } from './assert-platform-admin.js';
import { PlansService } from './plans.service.js';
import { CommissionService } from './commission.service.js';
import { BannersService } from './banners.service.js';
import { UsageService } from './usage.service.js';
import { AssignSubscriptionDto, CreatePlanDto, UpdatePlanDto } from './plans.dto.js';
import { UpsertCommissionConfigDto } from './commission.dto.js';
import { CreateBannerDto, UpdateBannerDto } from './banners.dto.js';
import { SetGracePeriodDto } from './usage.dto.js';

/**
 * Platform-admin-only routes: cross-tenant billing packaging, commission
 * configuration, and add-ons. Gated by manually checking `isSuperAdmin`
 * (see assert-platform-admin.ts) rather than `@Roles()`, since a platform
 * admin has no tenant membership for `@Roles()` to match against.
 */
@ApiBearerAuth()
@ApiTags('platform-admin')
@Controller('platform')
export class PlatformAdminController {
  constructor(
    private readonly plans: PlansService,
    private readonly commission: CommissionService,
    private readonly banners: BannersService,
    private readonly usage: UsageService,
  ) {}

  // ---- Plans ----

  @Post('plans')
  createPlan(@CurrentUser() user: AuthUser, @Body() dto: CreatePlanDto) {
    assertPlatformAdmin(user);
    return this.plans.createPlan(dto);
  }

  @Get('plans')
  listPlans(@CurrentUser() user: AuthUser) {
    assertPlatformAdmin(user);
    return this.plans.listPlans();
  }

  @Get('plans/:planId')
  getPlan(@CurrentUser() user: AuthUser, @Param('planId') planId: string) {
    assertPlatformAdmin(user);
    return this.plans.getPlan(planId);
  }

  @Patch('plans/:planId')
  updatePlan(@CurrentUser() user: AuthUser, @Param('planId') planId: string, @Body() dto: UpdatePlanDto) {
    assertPlatformAdmin(user);
    return this.plans.updatePlan(planId, dto);
  }

  @Delete('plans/:planId')
  deletePlan(@CurrentUser() user: AuthUser, @Param('planId') planId: string) {
    assertPlatformAdmin(user);
    return this.plans.deletePlan(planId);
  }

  // ---- Tenant subscriptions ----

  @Post('tenants/:tenantId/subscription')
  assignSubscription(@CurrentUser() user: AuthUser, @Param('tenantId') tenantId: string, @Body() dto: AssignSubscriptionDto) {
    assertPlatformAdmin(user);
    return this.plans.assignSubscription(tenantId, dto);
  }

  // ---- Commission configuration: global default ----

  @Get('commission-config')
  getGlobalCommissionConfig(@CurrentUser() user: AuthUser) {
    assertPlatformAdmin(user);
    return this.commission.getGlobalConfig();
  }

  @Put('commission-config')
  upsertGlobalCommissionConfig(@CurrentUser() user: AuthUser, @Body() dto: UpsertCommissionConfigDto) {
    assertPlatformAdmin(user);
    return this.commission.upsertGlobalConfig(dto);
  }

  // ---- Commission configuration: per-tenant override ----

  @Get('tenants/:tenantId/commission-config')
  getTenantCommissionOverride(@CurrentUser() user: AuthUser, @Param('tenantId') tenantId: string) {
    assertPlatformAdmin(user);
    return this.commission.getTenantOverride(tenantId);
  }

  @Put('tenants/:tenantId/commission-config')
  upsertTenantCommissionOverride(
    @CurrentUser() user: AuthUser,
    @Param('tenantId') tenantId: string,
    @Body() dto: UpsertCommissionConfigDto,
  ) {
    assertPlatformAdmin(user);
    return this.commission.upsertTenantOverride(tenantId, dto);
  }

  @Delete('tenants/:tenantId/commission-config')
  deleteTenantCommissionOverride(@CurrentUser() user: AuthUser, @Param('tenantId') tenantId: string) {
    assertPlatformAdmin(user);
    return this.commission.deleteTenantOverride(tenantId);
  }

  // ---- Banners ----

  @Post('banners')
  createBanner(@CurrentUser() user: AuthUser, @Body() dto: CreateBannerDto) {
    assertPlatformAdmin(user);
    return this.banners.createBanner(dto);
  }

  @Get('banners')
  listBanners(@CurrentUser() user: AuthUser) {
    assertPlatformAdmin(user);
    return this.banners.listBanners();
  }

  @Get('banners/:bannerId')
  getBanner(@CurrentUser() user: AuthUser, @Param('bannerId') bannerId: string) {
    assertPlatformAdmin(user);
    return this.banners.getBanner(bannerId);
  }

  @Patch('banners/:bannerId')
  updateBanner(@CurrentUser() user: AuthUser, @Param('bannerId') bannerId: string, @Body() dto: UpdateBannerDto) {
    assertPlatformAdmin(user);
    return this.banners.updateBanner(bannerId, dto);
  }

  @Delete('banners/:bannerId')
  deleteBanner(@CurrentUser() user: AuthUser, @Param('bannerId') bannerId: string) {
    assertPlatformAdmin(user);
    return this.banners.deleteBanner(bannerId);
  }

  // ---- Usage (platform-staff oversight of any tenant) ----

  @Get('tenants/:tenantId/usage')
  getTenantUsage(@CurrentUser() user: AuthUser, @Param('tenantId') tenantId: string) {
    assertPlatformAdmin(user);
    return this.usage.getUsage(tenantId);
  }

  @Patch('tenants/:tenantId/grace-period')
  setTenantGracePeriod(@CurrentUser() user: AuthUser, @Param('tenantId') tenantId: string, @Body() dto: SetGracePeriodDto) {
    assertPlatformAdmin(user);
    return this.usage.setGracePeriod(tenantId, dto);
  }
}
