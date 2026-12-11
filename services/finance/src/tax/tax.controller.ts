import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Internal, Roles, type AuthUser } from '@busos/common';

import { TaxService } from './tax.service.js';
import {
  ComputeTaxQueryDto,
  CreateTaxJurisdictionDto,
  CreateTaxRateDto,
  ListTaxRatesDto,
  UpdateTaxJurisdictionDto,
  UpdateTaxRateDto,
} from './tax.dto.js';

/**
 * Jurisdiction/rate CRUD is nested under the existing '/api/v1/finance' gateway prefix (see
 * packages/contracts/src/modules.ts) - no contracts rebuild required. Every CRUD route takes the
 * full AuthUser (not @CurrentTenantId()) and goes through TaxService.scopeFor, so a tenant-less
 * platform admin (`isSuperAdmin && !tenantId`) can manage the null-tenant platform-default
 * jurisdiction/rates - @CurrentTenantId() would reject that caller outright since it requires a
 * tenant membership.
 *
 * `compute` is the one pure-calculation, no-side-effect endpoint and is `@Internal()`-gated
 * (service-to-service only, e.g. called by booking/payment at pricing time) rather than staff
 * facing, per the task spec - it takes tenantId as an explicit query param (no AuthUser/tenant
 * context exists on an @Internal() call), same pattern as InternalController's existing routes.
 */
@ApiBearerAuth()
@ApiTags('finance-tax')
@Controller('finance/tax')
export class TaxController {
  constructor(private readonly tax: TaxService) {}

  @Roles('OWNER', 'ADMIN')
  @Post('jurisdictions')
  createJurisdiction(@CurrentUser() user: AuthUser, @Body() dto: CreateTaxJurisdictionDto) {
    return this.tax.createJurisdiction(this.tax.scopeFor(user), dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('jurisdictions')
  listJurisdictions(@CurrentUser() user: AuthUser) {
    return this.tax.listJurisdictions(this.tax.scopeFor(user));
  }

  @Roles('OWNER', 'ADMIN')
  @Get('jurisdictions/:id')
  getJurisdiction(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tax.getJurisdiction(this.tax.scopeFor(user), id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('jurisdictions/:id')
  updateJurisdiction(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateTaxJurisdictionDto) {
    return this.tax.updateJurisdiction(this.tax.scopeFor(user), id, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('jurisdictions/:id')
  deleteJurisdiction(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tax.deleteJurisdiction(this.tax.scopeFor(user), id);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('rates')
  createRate(@CurrentUser() user: AuthUser, @Body() dto: CreateTaxRateDto) {
    return this.tax.createRate(this.tax.scopeFor(user), dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('rates')
  listRates(@CurrentUser() user: AuthUser, @Query() query: ListTaxRatesDto) {
    return this.tax.listRates(this.tax.scopeFor(user), query);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('rates/:id')
  getRate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tax.getRate(this.tax.scopeFor(user), id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('rates/:id')
  updateRate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateTaxRateDto) {
    return this.tax.updateRate(this.tax.scopeFor(user), id, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('rates/:id')
  deleteRate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tax.deleteRate(this.tax.scopeFor(user), id);
  }

  @Internal()
  @Get('compute')
  compute(@Query() query: ComputeTaxQueryDto) {
    return this.tax.compute(query);
  }
}
