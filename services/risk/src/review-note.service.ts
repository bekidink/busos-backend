import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateReviewNoteDto, UpdateReviewNoteDto } from './review-note.dto.js';

const RESOLVED_STATUSES = new Set(['RESOLVED_ACTION_TAKEN', 'RESOLVED_NO_ACTION', 'CLOSED']);

@Injectable()
export class ReviewNoteService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreateReviewNoteDto) {
    const observations = await this.prisma.activityObservation.findMany({
      where: { id: { in: dto.observationIds }, tenantId },
    });
    if (observations.length !== dto.observationIds.length) {
      throw notFound('One or more activity observations');
    }

    return this.prisma.reviewNote.create({
      data: {
        tenantId,
        notes: dto.notes,
        observations: {
          create: dto.observationIds.map((observationId) => ({ observationId })),
        },
      },
      include: { observations: { include: { observation: true } } },
    });
  }

  list(tenantId: string, status?: string) {
    return this.prisma.reviewNote.findMany({
      where: { tenantId, status: status as never },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async findOne(tenantId: string, id: string) {
    const note = await this.prisma.reviewNote.findFirst({
      where: { id, tenantId },
      include: { observations: { include: { observation: true } } },
    });
    if (!note) throw notFound('Review note');
    return note;
  }

  async update(tenantId: string, id: string, dto: UpdateReviewNoteDto) {
    await this.findOne(tenantId, id);
    return this.prisma.reviewNote.update({
      where: { id },
      data: {
        status: dto.status,
        assignedToUserId: dto.assignedToUserId,
        notes: dto.notes,
        closedAt: dto.status && RESOLVED_STATUSES.has(dto.status) ? new Date() : undefined,
      },
    });
  }
}
