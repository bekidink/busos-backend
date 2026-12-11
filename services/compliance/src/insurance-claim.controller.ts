import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import {
  CreateInsuranceClaimDto,
  ToggleInsuranceClaimLegalHoldDto,
  UpdateInsuranceClaimDto,
  type InsuranceClaimCompensationStatusValue,
  type InsuranceClaimLiabilityReviewStatusValue,
} from './insurance-claim.dto.js';
import { InsuranceClaimService } from './insurance-claim.service.js';
import { EmergencyIncidentService } from './emergency-incident.service.js';

/**
 * Insurer claim reference, liability-review workflow, passenger-compensation tracking and a
 * legal-hold flag (PRD "Claims, insurance & incidents") - distinct from, but optionally linked
 * to, EmergencyIncidentController's operational SOS/incident reports. Staff/tenant-only (no
 * `@AllowGuest()` path here, unlike incident creation): filing/managing an insurance claim isn't
 * passenger self-service.
 */
@ApiBearerAuth()
@ApiTags('claims')
@Controller('claims')
export class InsuranceClaimController {
  constructor(
    private readonly claims: InsuranceClaimService,
    private readonly incidents: EmergencyIncidentService,
  ) {}

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreateInsuranceClaimDto) {
    return this.claims.create(tenantId, dto);
  }

  // List/get/update take the full AuthUser (not @CurrentTenantId()) so a platform admin
  // (isSuperAdmin, no tenant membership) can see across every tenant - the same
  // `isSuperAdmin && !tenantId` gate EmergencyIncidentService.scopeFor already implements,
  // reused here rather than duplicated.
  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('liabilityReviewStatus') liabilityReviewStatus?: InsuranceClaimLiabilityReviewStatusValue,
    @Query('compensationStatus') compensationStatus?: InsuranceClaimCompensationStatusValue,
  ) {
    const scope = this.incidents.scopeFor(user);
    return this.claims.list(scope, { liabilityReviewStatus, compensationStatus });
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = this.incidents.scopeFor(user);
    return this.claims.findOne(scope, id);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateInsuranceClaimDto) {
    const scope = this.incidents.scopeFor(user);
    return this.claims.update(scope, id, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch(':id/legal-hold')
  setLegalHold(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ToggleInsuranceClaimLegalHoldDto) {
    const scope = this.incidents.scopeFor(user);
    return this.claims.setLegalHold(scope, id, dto.legalHold);
  }
}
