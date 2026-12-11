import { Injectable } from '@nestjs/common';
import type { EventEnvelope } from '@busos/contracts';

import { PrismaService } from './prisma.service.js';

@Injectable()
export class ComplianceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Appends one immutable row for a domain event. Never updates or deletes. */
  record(event: EventEnvelope, tenantId: string | null) {
    return this.prisma.auditLogEntry.create({
      data: {
        id: event.eventId,
        tenantId: tenantId ?? undefined,
        eventType: event.eventType,
        producer: event.producer,
        aggregateId: event.aggregateId,
        occurredAt: new Date(event.occurredAt),
        payload: event.data as object,
      },
    });
  }

  list(tenantId: string, filters: { eventType?: string; producer?: string; aggregateId?: string; from?: string; to?: string }) {
    return this.prisma.auditLogEntry.findMany({
      where: {
        tenantId,
        eventType: filters.eventType,
        producer: filters.producer,
        aggregateId: filters.aggregateId,
        ...(filters.from || filters.to
          ? { occurredAt: { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) } }
          : {}),
      },
      orderBy: { occurredAt: 'desc' },
      take: 200,
    });
  }
}
