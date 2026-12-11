import { Injectable } from '@nestjs/common';
import type { Prisma } from './generated/prisma/client.js';

import { PrismaService } from './prisma.service.js';
import { ActivityRuleService } from './activity-rule.service.js';
import type { ActivityTierValue, ListActivityObservationsQueryDto, RecordActivityDto } from './activity-observation.dto.js';

@Injectable()
export class ActivityObservationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: ActivityRuleService,
  ) {}

  /**
   * Pure logging/reporting call: it always succeeds and returns information, it never rejects
   * or alters the caller's own request in any way. Callers should fire-and-forget this (not
   * block their own response on it).
   *
   * Counting approach: every call persists one row (append-only), so "how many times has this
   * subject+metric happened in the last N minutes" is a simple count of prior rows in that
   * window - no separate counter table to keep in sync.
   */
  async record(dto: RecordActivityDto): Promise<{ recorded: true; observationId: string; tier: ActivityTierValue }> {
    const rule = await this.rules.resolveActiveRule(dto.tenantId, dto.metricKey);

    let tier: ActivityTierValue = 'LOW';
    let priorCount = 0;
    if (rule) {
      const since = new Date(Date.now() - rule.windowMinutes * 60_000);
      priorCount = await this.prisma.activityObservation.count({
        where: {
          tenantId: dto.tenantId,
          metricKey: dto.metricKey,
          subjectType: dto.subjectType,
          subjectId: dto.subjectId,
          occurredAt: { gte: since },
        },
      });
      // +1 counts this call itself, so the first call that reaches the threshold is the one
      // that gets flagged, not the one after it.
      const countIncludingThis = priorCount + 1;
      if (countIncludingThis >= rule.threshold * 2) tier = 'HIGH';
      else if (countIncludingThis >= rule.threshold) tier = 'MEDIUM';
    }

    const observation = await this.prisma.activityObservation.create({
      data: {
        tenantId: dto.tenantId,
        ruleId: rule?.id ?? null,
        metricKey: dto.metricKey,
        subjectType: dto.subjectType,
        subjectId: dto.subjectId,
        details: { context: dto.context ?? {}, priorCount, windowMinutes: rule?.windowMinutes ?? null, threshold: rule?.threshold ?? null } as Prisma.InputJsonValue,
        tier,
      },
    });

    return { recorded: true, observationId: observation.id, tier };
  }

  list(tenantId: string, filters: ListActivityObservationsQueryDto) {
    return this.prisma.activityObservation.findMany({
      where: {
        tenantId,
        metricKey: filters.metricKey,
        tier: filters.tier,
        subjectType: filters.subjectType,
      },
      orderBy: { occurredAt: 'desc' },
      take: 200,
    });
  }
}
