import { Injectable } from '@nestjs/common';
import { badRequest, notFound, type AuthUser } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateActivityRuleDto, UpdateActivityRuleDto } from './activity-rule.dto.js';

export interface RuleScope {
  tenantId: string | null;
}

@Injectable()
export class ActivityRuleService {
  constructor(private readonly prisma: PrismaService) {}

  /** Platform-default rules (tenantId null) are only manageable by a tenant-less superadmin
   * session - never gate on `isSuperAdmin` alone, since a superadmin account can also hold a
   * real tenant membership (same convention used across this codebase, e.g. finance's tax
   * jurisdictions). */
  scopeFor(user: AuthUser): RuleScope {
    if (user.isSuperAdmin && !user.tenantId) return { tenantId: null };
    if (!user.tenantId) throw badRequest('tenant_required', 'This action requires an active tenant membership.');
    return { tenantId: user.tenantId };
  }

  create(scope: RuleScope, dto: CreateActivityRuleDto) {
    return this.prisma.activityRule.create({
      data: {
        tenantId: scope.tenantId,
        metricKey: dto.metricKey,
        threshold: dto.threshold,
        windowMinutes: dto.windowMinutes,
        isActive: dto.isActive ?? true,
      },
    });
  }

  list(scope: RuleScope) {
    return this.prisma.activityRule.findMany({
      where: { tenantId: scope.tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(scope: RuleScope, id: string) {
    const rule = await this.prisma.activityRule.findFirst({ where: { id, tenantId: scope.tenantId } });
    if (!rule) throw notFound('Activity rule');
    return rule;
  }

  async update(scope: RuleScope, id: string, dto: UpdateActivityRuleDto) {
    await this.findOne(scope, id);
    return this.prisma.activityRule.update({
      where: { id },
      data: {
        threshold: dto.threshold,
        windowMinutes: dto.windowMinutes,
        isActive: dto.isActive,
      },
    });
  }

  /** Active rule for a metric, preferring the tenant's own over the platform-wide default. */
  async resolveActiveRule(tenantId: string, metricKey: string) {
    const tenantRule = await this.prisma.activityRule.findFirst({
      where: { tenantId, metricKey, isActive: true },
    });
    if (tenantRule) return tenantRule;
    return this.prisma.activityRule.findFirst({
      where: { tenantId: null, metricKey, isActive: true },
    });
  }
}
