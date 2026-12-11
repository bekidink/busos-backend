import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateRequisitionDto } from './requisition.dto.js';

/** Legal next statuses for a Requisition - DRAFT -> SUBMITTED -> APPROVED/REJECTED.
 * APPROVED/REJECTED are terminal: once a decision is made it isn't revisited. */
const TRANSITIONS: Record<string, string[]> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['APPROVED', 'REJECTED'],
  APPROVED: [],
  REJECTED: [],
};

@Injectable()
export class RequisitionService {
  constructor(private readonly prisma: PrismaService) {}

  create(tenantId: string, requestedByUserId: string, dto: CreateRequisitionDto) {
    return this.prisma.requisition.create({
      data: {
        tenantId,
        requestedByUserId,
        description: dto.description,
        lines: {
          create: dto.lines.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            estimatedUnitCostCents: line.estimatedUnitCostCents,
          })),
        },
      },
      include: { lines: true },
    });
  }

  list(tenantId: string, filters: { status?: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' }) {
    return this.prisma.requisition.findMany({
      where: { tenantId, status: filters.status },
      include: { lines: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getRequisition(tenantId: string, requisitionId: string) {
    const requisition = await this.prisma.requisition.findFirst({
      where: { id: requisitionId, tenantId },
      include: { lines: true },
    });
    if (!requisition) throw notFound('Requisition');
    return requisition;
  }

  private async transition(tenantId: string, requisitionId: string, next: 'SUBMITTED' | 'APPROVED' | 'REJECTED') {
    const requisition = await this.getRequisition(tenantId, requisitionId);
    if (!TRANSITIONS[requisition.status]?.includes(next)) {
      throw badRequest('invalid_transition', `Cannot move a requisition from ${requisition.status} to ${next}.`);
    }
    return this.prisma.requisition.update({
      where: { id: requisition.id },
      data: { status: next },
      include: { lines: true },
    });
  }

  submit(tenantId: string, requisitionId: string) {
    return this.transition(tenantId, requisitionId, 'SUBMITTED');
  }

  approve(tenantId: string, requisitionId: string) {
    return this.transition(tenantId, requisitionId, 'APPROVED');
  }

  reject(tenantId: string, requisitionId: string) {
    return this.transition(tenantId, requisitionId, 'REJECTED');
  }
}
