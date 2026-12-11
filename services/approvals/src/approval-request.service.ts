import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError, conflict, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type {
  ApprovalStatusValue,
  CreateApprovalRequestDto,
  DecideApprovalRequestDto,
} from './approval-request.dto.js';

@Injectable()
export class ApprovalRequestService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateApprovalRequestDto) {
    return this.prisma.approvalRequest.create({
      data: {
        tenantId: dto.tenantId,
        requestType: dto.requestType,
        referenceId: dto.referenceId,
        requestedByUserId: dto.requestedByUserId,
        amountCents: dto.amountCents,
        reason: dto.reason,
        status: 'PENDING',
      },
    });
  }

  list(tenantId: string, filters: { status?: ApprovalStatusValue; requestType?: string }) {
    return this.prisma.approvalRequest.findMany({
      where: { tenantId, status: filters.status, requestType: filters.requestType },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async findOne(tenantId: string, id: string) {
    const request = await this.prisma.approvalRequest.findFirst({ where: { id, tenantId } });
    if (!request) throw notFound('Approval request');
    return request;
  }

  /**
   * Decides a PENDING request. Two hard rules, both with no exception:
   *  - a request can only be decided once (409 if it's already APPROVED/REJECTED);
   *  - the decider can never be the requester (403 self_approval_not_allowed), even a
   *    superadmin account that also holds a real tenant membership (see this codebase's
   *    "never gate on isSuperAdmin alone" staff-gating convention - this check is on user
   *    identity, not role, so it holds regardless of who's deciding).
   */
  async decide(tenantId: string, id: string, decidedByUserId: string, dto: DecideApprovalRequestDto) {
    const request = await this.findOne(tenantId, id);

    if (request.requestedByUserId === decidedByUserId) {
      throw new AppError(HttpStatus.FORBIDDEN, 'self_approval_not_allowed', 'You cannot approve or reject your own request.');
    }
    if (request.status !== 'PENDING') {
      throw conflict('already_decided', `This request was already ${request.status.toLowerCase()}.`);
    }

    return this.prisma.approvalRequest.update({
      where: { id: request.id },
      data: {
        status: dto.approve ? 'APPROVED' : 'REJECTED',
        decidedByUserId,
        decidedAt: new Date(),
        decisionNote: dto.decisionNote ?? null,
      },
    });
  }
}
