import { Inject, Injectable, Logger } from '@nestjs/common';
import { REDIS, badRequest, buildEvent, conflict, notFound, publishToStream, type AuthUser } from '@busos/common';
import type { Redis } from 'ioredis';

import { ComplianceService } from './compliance.service.js';
import type {
  CreateEmergencyIncidentDto,
  EmergencyIncidentCategoryValue,
  EmergencyIncidentSeverityValue,
  EmergencyIncidentStatusValue,
} from './emergency-incident.dto.js';
import type { EmergencyIncidentModel } from './generated/prisma/models.js';
import { PrismaService } from './prisma.service.js';

export interface EmergencyIncidentListFilters {
  status?: EmergencyIncidentStatusValue;
  severity?: EmergencyIncidentSeverityValue;
  category?: EmergencyIncidentCategoryValue;
  tripId?: string;
  dateFrom?: string;
  dateTo?: string;
}

/** Caller's data scope: a single tenant, or (platform admin only) every tenant. */
export interface IncidentScope {
  tenantId?: string;
  isPlatformAdmin: boolean;
}

const ESCALATED_SEVERITIES = new Set(['HIGH', 'CRITICAL']);

@Injectable()
export class EmergencyIncidentService {
  private readonly logger = new Logger(EmergencyIncidentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly compliance: ComplianceService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /**
   * Scope for the list endpoint: a tenant-scoped caller sees only their own
   * tenant's incidents; a tenant-less super-admin (`isSuperAdmin && !tenantId`
   * - the same platform-admin gate used elsewhere this session, e.g. support
   * tickets/no-show reports) sees across every tenant.
   */
  scopeFor(user: AuthUser): IncidentScope {
    if (user.isSuperAdmin && !user.tenantId) return { isPlatformAdmin: true };
    if (!user.tenantId) throw badRequest('tenant_required', 'This action requires an active tenant membership.');
    return { tenantId: user.tenantId, isPlatformAdmin: false };
  }

  /**
   * reporterType/reportedByUserId are derived from the caller, never the body
   * - a guest (passenger self-service) token reports GUEST with no user id
   * attached (its subject isn't a real users-table row), a staff token
   * reports STAFF. A guest report must reference a trip or vehicle, since
   * that's the only context a passenger can meaningfully give; staff aren't
   * required to (e.g. a dispatcher logging a non-trip incident at a depot).
   */
  async create(tenantId: string, user: AuthUser, dto: CreateEmergencyIncidentDto): Promise<EmergencyIncidentModel> {
    if (user.isGuest && !dto.tripId && !dto.vehicleId) {
      throw badRequest('trip_or_vehicle_required', 'A guest-reported incident must reference a tripId or vehicleId.');
    }

    const incident = await this.prisma.emergencyIncident.create({
      data: {
        tenantId,
        tripId: dto.tripId,
        vehicleId: dto.vehicleId,
        reporterType: user.isGuest ? 'GUEST' : 'STAFF',
        reportedByUserId: user.isGuest ? null : user.userId,
        severity: dto.severity,
        category: dto.category ?? 'OTHER',
        description: dto.description,
        location: dto.location,
      },
    });

    if (ESCALATED_SEVERITIES.has(incident.severity)) {
      await this.recordToAuditTrail(incident);
    }

    return incident;
  }

  /**
   * Writes a HIGH/CRITICAL incident into the same immutable audit trail
   * every other domain event lands in (AuditLogEntry, via the unmodified
   * ComplianceService.record() this service already exposes for the Redis
   * stream consumer) - not a separate table or notification path. The event
   * is also published onto the shared stream with the same envelope/publish
   * helper every producer uses, so any future consumer (e.g. an alerting
   * service) can subscribe to `emergency-incident.reported` with zero further
   * work on Compliance's side. That publish is best-effort: the audit row
   * (already committed above) is the source of truth, so a Redis failure here
   * is logged, not thrown - Compliance doesn't have (or need) an outbox for a
   * record it originates itself and writes synchronously within the request.
   */
  private async recordToAuditTrail(incident: EmergencyIncidentModel) {
    const event = buildEvent('compliance-service', 'emergency-incident.reported', incident.id, {
      tenantId: incident.tenantId,
      incidentId: incident.id,
      tripId: incident.tripId,
      vehicleId: incident.vehicleId,
      severity: incident.severity as 'HIGH' | 'CRITICAL',
      category: incident.category,
      description: incident.description,
      reportedBy: incident.reporterType,
    });

    await this.compliance.record(event, incident.tenantId);

    try {
      await publishToStream(this.redis, event);
    } catch (error) {
      this.logger.warn(`Failed to publish emergency-incident.reported (${incident.id}) to the event stream: ${error}`);
    }
  }

  list(scope: IncidentScope, filters: EmergencyIncidentListFilters) {
    const parsedFrom = filters.dateFrom ? new Date(filters.dateFrom) : undefined;
    const parsedTo = filters.dateTo ? new Date(filters.dateTo) : undefined;
    if ((filters.dateFrom && Number.isNaN(parsedFrom?.getTime())) || (filters.dateTo && Number.isNaN(parsedTo?.getTime()))) {
      throw badRequest('invalid_date', 'dateFrom/dateTo must be valid ISO date strings.');
    }

    return this.prisma.emergencyIncident.findMany({
      where: {
        tenantId: scope.tenantId,
        status: filters.status,
        severity: filters.severity,
        category: filters.category,
        tripId: filters.tripId,
        ...(parsedFrom || parsedTo ? { createdAt: { gte: parsedFrom, lte: parsedTo } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  private async findInScope(scope: IncidentScope, id: string): Promise<EmergencyIncidentModel> {
    const incident = await this.prisma.emergencyIncident.findFirst({ where: { id, tenantId: scope.tenantId } });
    if (!incident) throw notFound('Emergency incident');
    return incident;
  }

  /** REPORTED -> ACKNOWLEDGED. Idempotent if already acknowledged/in progress; rejected once resolved. */
  async acknowledge(scope: IncidentScope, id: string): Promise<EmergencyIncidentModel> {
    const incident = await this.findInScope(scope, id);
    if (incident.status === 'RESOLVED') {
      throw conflict('incident_already_resolved', 'This incident has already been resolved.');
    }
    if (incident.status !== 'REPORTED') return incident;

    return this.prisma.emergencyIncident.update({
      where: { id },
      data: { status: 'ACKNOWLEDGED', acknowledgedAt: new Date() },
    });
  }

  /** Any non-terminal status -> RESOLVED, with mandatory resolution notes. */
  async resolve(scope: IncidentScope, id: string, resolutionNotes: string): Promise<EmergencyIncidentModel> {
    const incident = await this.findInScope(scope, id);
    if (incident.status === 'RESOLVED') {
      throw conflict('incident_already_resolved', 'This incident has already been resolved.');
    }

    return this.prisma.emergencyIncident.update({
      where: { id },
      data: { status: 'RESOLVED', resolvedAt: new Date(), resolutionNotes },
    });
  }
}
