import { Injectable } from '@nestjs/common';
import { badRequest, forbidden, notFound, skipTake, toPage, type AuthUser } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type { AddEvidenceDto, CreateSubjectDto, DecisionDto, ListSubmissionsQueryDto, ReviewSubjectDto } from './kyc.dto.js';

/** Statuses a submission may be claimed from - a fresh one, or one sent back for more info and resubmitted. */
const CLAIMABLE_FROM = ['PENDING', 'NEEDS_MORE_INFO'] as const;

@Injectable()
export class KycService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  /**
   * Gates the platform-review endpoints. Checked manually rather than via `@Roles()`,
   * since `@Roles()` with no tenant role set on the user would just fall through to
   * "any authenticated staff user" (see AuthGuard) - the same reasoning identity's
   * tenancy module uses for its own platform/super-admin routes. A finer-grained
   * PLATFORM_KYC_REVIEWER permission may land later; this does not depend on it.
   */
  assertPlatformAdmin(user: AuthUser) {
    if (!user.isSuperAdmin) throw forbidden('This action is restricted to platform administrators.');
  }

  async createSubject(tenantId: string, dto: CreateSubjectDto) {
    const existing = await this.prisma.kycSubject.findUnique({
      where: { tenantId_subjectType_subjectRefId: { tenantId, subjectType: dto.subjectType, subjectRefId: dto.subjectRefId } },
    });
    if (existing) return existing;
    return this.prisma.kycSubject.create({
      data: { tenantId, subjectType: dto.subjectType, subjectRefId: dto.subjectRefId, displayName: dto.displayName },
    });
  }

  list(
    tenantId: string,
    filters: {
      subjectType?: 'OPERATOR_STAFF' | 'CREW' | 'VEHICLE_OWNER';
      status?: 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'NEEDS_MORE_INFO';
    },
  ) {
    return this.prisma.kycSubject.findMany({
      where: { tenantId, subjectType: filters.subjectType, status: filters.status },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getSubject(tenantId: string, subjectId: string) {
    const subject = await this.prisma.kycSubject.findFirst({ where: { id: subjectId, tenantId }, include: { evidence: true } });
    if (!subject) throw notFound('KYC subject');
    return subject;
  }

  async giveConsent(tenantId: string, subjectId: string) {
    const subject = await this.prisma.kycSubject.findFirst({ where: { id: subjectId, tenantId } });
    if (!subject) throw notFound('KYC subject');
    return this.prisma.kycSubject.update({ where: { id: subjectId }, data: { consentGivenAt: new Date() } });
  }

  async addEvidence(tenantId: string, subjectId: string, dto: AddEvidenceDto) {
    const subject = await this.prisma.kycSubject.findFirst({ where: { id: subjectId, tenantId } });
    if (!subject) throw notFound('KYC subject');
    await this.peers.confirmFileExists(dto.fileId);
    return this.prisma.kycEvidence.create({
      data: { tenantId, subjectId, documentType: dto.documentType, fileId: dto.fileId },
    });
  }

  /** Tenant self-review (own OWNER/ADMIN), unchanged in behavior - now also logs to the audit trail. */
  async review(tenantId: string, subjectId: string, actorUserId: string, dto: ReviewSubjectDto) {
    const subject = await this.prisma.kycSubject.findFirst({ where: { id: subjectId, tenantId } });
    if (!subject) throw notFound('KYC subject');
    if (dto.status === 'APPROVED' && !subject.consentGivenAt) {
      throw badRequest('consent_required', 'This subject has not recorded consent yet.');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.kycSubject.update({
        where: { id: subjectId },
        data: { verificationLevel: dto.verificationLevel, status: dto.status, reviewNote: dto.reviewNote },
      });
      if (subject.status !== dto.status) {
        await tx.kycReviewEvent.create({
          data: {
            tenantId,
            subjectId,
            fromStatus: subject.status,
            toStatus: dto.status,
            actorUserId,
            notes: dto.reviewNote,
          },
        });
      }
      return updated;
    });
  }

  // ---- Platform review workflow (cross-tenant, isSuperAdmin only) ----------------

  async listForReview(query: ListSubmissionsQueryDto, bearerToken: string | undefined) {
    let tenantId: string | undefined;
    if (query.tenantSlug) {
      if (!bearerToken) throw badRequest('tenant_lookup_failed', 'Missing bearer token to resolve tenant slug.');
      const resolved = await this.peers.resolveTenantIdBySlug(bearerToken, query.tenantSlug);
      if (!resolved) throw notFound(`Tenant "${query.tenantSlug}"`);
      tenantId = resolved;
    }

    const where = { status: query.status, tenantId };
    const [items, total] = await Promise.all([
      this.prisma.kycSubject.findMany({ where, orderBy: { createdAt: 'asc' }, ...skipTake(query) }),
      this.prisma.kycSubject.count({ where }),
    ]);
    return toPage(items, total, query);
  }

  async claim(adminUserId: string, subjectId: string) {
    const subject = await this.prisma.kycSubject.findUnique({ where: { id: subjectId } });
    if (!subject) throw notFound('KYC submission');
    if (!CLAIMABLE_FROM.includes(subject.status as (typeof CLAIMABLE_FROM)[number])) {
      throw badRequest(
        'invalid_status',
        `Cannot claim a submission in status ${subject.status}. Only PENDING or NEEDS_MORE_INFO submissions can be claimed.`,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.kycSubject.update({
        where: { id: subjectId },
        data: { status: 'IN_REVIEW', reviewedByUserId: adminUserId },
      });
      await tx.kycReviewEvent.create({
        data: {
          tenantId: subject.tenantId,
          subjectId,
          fromStatus: subject.status,
          toStatus: 'IN_REVIEW',
          actorUserId: adminUserId,
        },
      });
      return updated;
    });
  }

  async decide(adminUserId: string, subjectId: string, dto: DecisionDto) {
    const subject = await this.prisma.kycSubject.findUnique({ where: { id: subjectId } });
    if (!subject) throw notFound('KYC submission');
    if (subject.status !== 'IN_REVIEW') {
      throw badRequest('invalid_status', 'Only a submission that is IN_REVIEW can receive a decision. Claim it first.');
    }
    if (dto.decision === 'APPROVED' && !subject.consentGivenAt) {
      throw badRequest('consent_required', 'This subject has not recorded consent yet.');
    }
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.kycSubject.update({
        where: { id: subjectId },
        data: {
          status: dto.decision,
          reviewNote: dto.notes ?? subject.reviewNote,
          reviewedAt: now,
          reviewedByUserId: adminUserId,
        },
      });
      await tx.kycReviewEvent.create({
        data: {
          tenantId: subject.tenantId,
          subjectId,
          fromStatus: subject.status,
          toStatus: dto.decision,
          actorUserId: adminUserId,
          notes: dto.notes,
        },
      });
      return updated;
    });
  }
}
