import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { CreateEmergencyIncidentDto, ResolveEmergencyIncidentDto } from './emergency-incident.dto.js';
import { EmergencyIncidentService } from './emergency-incident.service.js';
import type {
  EmergencyIncidentCategoryValue,
  EmergencyIncidentSeverityValue,
  EmergencyIncidentStatusValue,
} from './emergency-incident.dto.js';
import { InsuranceClaimService } from './insurance-claim.service.js';

/**
 * Incident/SOS reporting and tracking tied to trips/vehicles (PRD "emergency
 * management"). `create` is reachable by any staff role *and* by a guest
 * (passenger self-service) token - mirrors support's no-show-report pattern
 * (one endpoint, `@AllowGuest()`, reporterType derived from the caller)
 * rather than a separate `/guest` sub-route, since an SOS report shouldn't
 * depend on the reporter remembering which endpoint applies to them.
 */
@ApiBearerAuth()
@ApiTags('emergency-incidents')
@Controller('emergency-incidents')
export class EmergencyIncidentController {
  constructor(
    private readonly incidents: EmergencyIncidentService,
    private readonly claims: InsuranceClaimService,
  ) {}

  @AllowGuest()
  @Post()
  create(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateEmergencyIncidentDto) {
    return this.incidents.create(tenantId, user, dto);
  }

  // List/acknowledge/resolve take the full AuthUser (not @CurrentTenantId()) so a
  // platform admin (isSuperAdmin, no tenant membership) can see across every tenant,
  // the same `isSuperAdmin && !tenantId` gate used elsewhere this session.
  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: EmergencyIncidentStatusValue,
    @Query('severity') severity?: EmergencyIncidentSeverityValue,
    @Query('category') category?: EmergencyIncidentCategoryValue,
    @Query('tripId') tripId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const scope = this.incidents.scopeFor(user);
    return this.incidents.list(scope, { status, severity, category, tripId, dateFrom, dateTo });
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch(':id/acknowledge')
  acknowledge(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = this.incidents.scopeFor(user);
    return this.incidents.acknowledge(scope, id);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch(':id/resolve')
  resolve(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ResolveEmergencyIncidentDto) {
    const scope = this.incidents.scopeFor(user);
    return this.incidents.resolve(scope, id, dto.resolutionNotes);
  }

  /** Claims (InsuranceClaimController's own resource) linked to this incident - kept here rather
   * than under a new top-level route since it's scoped by incident id, not a claims list filter. */
  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get(':id/claims')
  listClaims(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = this.incidents.scopeFor(user);
    return this.claims.listForIncident(scope, id);
  }
}
