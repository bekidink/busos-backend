import { Injectable } from '@nestjs/common';
import { conflict, notFound } from '@busos/common';

import type {
  CreateInsuranceClaimDto,
  InsuranceClaimCompensationStatusValue,
  InsuranceClaimLiabilityReviewStatusValue,
  UpdateInsuranceClaimDto,
} from './insurance-claim.dto.js';
import type { InsuranceClaimModel } from './generated/prisma/models.js';
import { PrismaService } from './prisma.service.js';
import type { IncidentScope } from './emergency-incident.service.js';

export interface InsuranceClaimListFilters {
  liabilityReviewStatus?: InsuranceClaimLiabilityReviewStatusValue;
  compensationStatus?: InsuranceClaimCompensationStatusValue;
}

/**
 * Insurer claim reference, liability-review workflow, passenger-compensation tracking and a
 * legal-hold flag. Distinct from EmergencyIncidentService: a claim may optionally originate
 * from an incident (incidentId) but has its own lifecycle (liability review, compensation,
 * resolution) that doesn't map onto the incident's own status. No event publishing here - unlike
 * a HIGH/CRITICAL incident, nothing downstream currently needs to react to a claim's lifecycle,
 * so (per the service's own "don't build what nothing consumes yet" precedent) this stays a
 * plain CRUD surface over AuditLogEntry-free tenant data, reusing EmergencyIncidentService's
 * scopeFor()/IncidentScope for the platform-admin-vs-tenant split rather than duplicating it.
 */
@Injectable()
export class InsuranceClaimService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreateInsuranceClaimDto): Promise<InsuranceClaimModel> {
    if (dto.incidentId) {
      const incident = await this.prisma.emergencyIncident.findFirst({ where: { id: dto.incidentId, tenantId } });
      if (!incident) throw notFound('Emergency incident');
    }

    return this.prisma.insuranceClaim.create({
      data: {
        tenantId,
        incidentId: dto.incidentId,
        insurerName: dto.insurerName,
        insurerClaimReference: dto.insurerClaimReference,
      },
    });
  }

  list(scope: IncidentScope, filters: InsuranceClaimListFilters) {
    return this.prisma.insuranceClaim.findMany({
      where: {
        tenantId: scope.tenantId,
        liabilityReviewStatus: filters.liabilityReviewStatus,
        compensationStatus: filters.compensationStatus,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  /** Claims linked to a given incident - backs GET /emergency-incidents/:id/claims. */
  listForIncident(scope: IncidentScope, incidentId: string) {
    return this.prisma.insuranceClaim.findMany({
      where: { tenantId: scope.tenantId, incidentId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  private async findInScope(scope: IncidentScope, id: string): Promise<InsuranceClaimModel> {
    const claim = await this.prisma.insuranceClaim.findFirst({ where: { id, tenantId: scope.tenantId } });
    if (!claim) throw notFound('Insurance claim');
    return claim;
  }

  async findOne(scope: IncidentScope, id: string): Promise<InsuranceClaimModel> {
    return this.findInScope(scope, id);
  }

  /** Liability review / compensation / resolution update. Refused with 409 while legalHold is true. */
  async update(scope: IncidentScope, id: string, dto: UpdateInsuranceClaimDto): Promise<InsuranceClaimModel> {
    const claim = await this.findInScope(scope, id);
    this.assertNotOnLegalHold(claim);

    const resolvedAt = dto.resolvedAt !== undefined ? new Date(dto.resolvedAt) : undefined;

    return this.prisma.insuranceClaim.update({
      where: { id },
      data: {
        insurerName: dto.insurerName,
        insurerClaimReference: dto.insurerClaimReference,
        liabilityReviewStatus: dto.liabilityReviewStatus,
        compensationAmountCents: dto.compensationAmountCents,
        compensationStatus: dto.compensationStatus,
        resolution: dto.resolution,
        resolvedAt,
      },
    });
  }

  /** Toggles the legal-hold flag itself - the one change always allowed regardless of its current value. */
  async setLegalHold(scope: IncidentScope, id: string, legalHold: boolean): Promise<InsuranceClaimModel> {
    await this.findInScope(scope, id);
    return this.prisma.insuranceClaim.update({ where: { id }, data: { legalHold } });
  }

  private assertNotOnLegalHold(claim: InsuranceClaimModel) {
    if (claim.legalHold) {
      throw conflict('claim_on_legal_hold', 'This claim is on legal hold and cannot be modified until the hold is lifted.');
    }
  }
}
