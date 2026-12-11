import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import type { CreateIncidentDto, IncidentStatusValue, PostIncidentUpdateDto } from './incident.dto.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class IncidentService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creating an incident posts its first timeline entry in the same write - an incident is
   * never reported without at least one update, the standard status-page pattern. */
  async create(createdByUserId: string | null, dto: CreateIncidentDto) {
    const status = dto.status ?? 'INVESTIGATING';
    return this.prisma.incidentReport.create({
      data: {
        title: dto.title,
        status,
        impact: dto.impact,
        affectedComponentIds: dto.affectedComponentIds,
        startedAt: dto.startedAt ? new Date(dto.startedAt) : new Date(),
        createdByUserId,
        updates: {
          create: {
            status,
            message: dto.initialMessage ?? `${dto.title} - ${status.toLowerCase()}.`,
          },
        },
      },
      include: { updates: { orderBy: { postedAt: 'asc' } } },
    });
  }

  /** Posting a timeline update also advances the parent incident's own status to the update's
   * status, and sets resolvedAt the first time it's posted as RESOLVED - see
   * /status-page/overview's active-incident computation, which excludes RESOLVED incidents. */
  async postUpdate(incidentId: string, dto: PostIncidentUpdateDto) {
    const incident = await this.prisma.incidentReport.findUnique({ where: { id: incidentId } });
    if (!incident) throw notFound('Incident');

    const resolvedAt = dto.status === 'RESOLVED' ? (incident.resolvedAt ?? new Date()) : null;

    const [, update] = await this.prisma.$transaction([
      this.prisma.incidentReport.update({ where: { id: incidentId }, data: { status: dto.status, resolvedAt } }),
      this.prisma.incidentUpdate.create({ data: { incidentId, status: dto.status, message: dto.message } }),
    ]);
    return update;
  }

  /** Unresolved incidents, newest first - feeds /status-page/overview's severity computation. */
  listActive() {
    return this.prisma.incidentReport.findMany({
      where: { status: { not: 'RESOLVED' } },
      orderBy: { startedAt: 'desc' },
      include: { updates: { orderBy: { postedAt: 'asc' } } },
    });
  }

  list(status?: IncidentStatusValue, limit = 20) {
    return this.prisma.incidentReport.findMany({
      where: status ? { status } : undefined,
      orderBy: { startedAt: 'desc' },
      take: limit,
      include: { updates: { orderBy: { postedAt: 'asc' } } },
    });
  }
}
