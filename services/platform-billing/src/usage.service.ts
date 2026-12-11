import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { IncrementUsageDto, SetGracePeriodDto } from './usage.dto.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface MetricUsage {
  metricKey: string;
  currentValue: number;
  /** Null means unlimited (either the plan's entitlement row is explicitly null, or no entitlement is configured for this metric). */
  limitValue: number | null;
  overQuota: boolean;
}

export interface GraceInfo {
  inGracePeriod: boolean;
  graceDaysRemaining: number | null;
}

export interface TenantUsageSnapshot extends GraceInfo {
  tenantId: string;
  periodStart: string;
  periodEnd: string;
  metrics: MetricUsage[];
}

export interface IncrementResult {
  currentValue: number;
  limitValue: number | null;
  overQuota: boolean;
}

@Injectable()
export class UsageService {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Called by other services whenever a metered action happens ----

  /**
   * Finds or creates the `UsageCounter` row for this metric's current period,
   * adds `amount`, and reports whether the tenant is now over its plan's
   * entitlement for that metric. This never blocks or throws on "over
   * quota" - it only reports the state. Whether to actually refuse the
   * caller's own action is that service's policy decision, not this one's.
   */
  async increment(dto: IncrementUsageDto): Promise<IncrementResult> {
    const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
    const { periodStart, periodEnd } = this.periodFor(occurredAt);

    const counter = await this.prisma.usageCounter.upsert({
      where: { tenantId_metricKey_periodStart: { tenantId: dto.tenantId, metricKey: dto.metricKey, periodStart } },
      create: { tenantId: dto.tenantId, metricKey: dto.metricKey, periodStart, periodEnd, currentValue: dto.amount },
      update: { currentValue: { increment: dto.amount } },
    });

    const limitValue = await this.limitFor(dto.tenantId, dto.metricKey);
    return { currentValue: counter.currentValue, limitValue, overQuota: isOverQuota(counter.currentValue, limitValue) };
  }

  // ---- Reads: a tenant's own current-period usage, or (for platform admin) any tenant's ----

  async getUsage(tenantId: string): Promise<TenantUsageSnapshot> {
    const { periodStart, periodEnd } = this.periodFor(new Date());

    const [subscription, counters] = await Promise.all([
      this.prisma.tenantSubscription.findUnique({ where: { tenantId }, include: { plan: { include: { entitlements: true } } } }),
      this.prisma.usageCounter.findMany({ where: { tenantId, periodStart } }),
    ]);

    const counterByKey = new Map(counters.map((c) => [c.metricKey, c]));
    const entitlementByKey = new Map((subscription?.plan.entitlements ?? []).map((e) => [e.metricKey, e]));
    const metricKeys = new Set<string>([...counterByKey.keys(), ...entitlementByKey.keys()]);

    const metrics: MetricUsage[] = [...metricKeys].sort().map((metricKey) => {
      const currentValue = counterByKey.get(metricKey)?.currentValue ?? 0;
      const limitValue = entitlementByKey.get(metricKey)?.limitValue ?? null;
      return { metricKey, currentValue, limitValue, overQuota: isOverQuota(currentValue, limitValue) };
    });

    return {
      tenantId,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      metrics,
      ...this.graceInfo(subscription?.gracePeriodEndsAt ?? null, metrics),
    };
  }

  // ---- Platform-admin: set/clear a tenant's grace-period deadline ----

  async setGracePeriod(tenantId: string, dto: SetGracePeriodDto) {
    const existing = await this.prisma.tenantSubscription.findUnique({ where: { tenantId } });
    if (!existing) throw notFound('Subscription');
    return this.prisma.tenantSubscription.update({
      where: { tenantId },
      data: { gracePeriodEndsAt: dto.gracePeriodEndsAt ? new Date(dto.gracePeriodEndsAt) : null },
      include: { plan: true },
    });
  }

  // ---- Helpers ----

  /**
   * Calendar-month period boundaries (UTC) containing `at`. Documented
   * simplification: every metric's period is a plain calendar month, not a
   * rolling 30-day window or a window anchored to the tenant's subscription
   * start/renewal date.
   */
  private periodFor(at: Date): { periodStart: Date; periodEnd: Date } {
    const periodStart = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1, 0, 0, 0, 0));
    const periodEnd = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1, 0, 0, 0, 0));
    return { periodStart, periodEnd };
  }

  /** Null (unlimited) if the tenant has no active subscription or the plan has no entitlement row for this metric. */
  private async limitFor(tenantId: string, metricKey: string): Promise<number | null> {
    const subscription = await this.prisma.tenantSubscription.findUnique({ where: { tenantId } });
    if (!subscription) return null;
    const entitlement = await this.prisma.planEntitlement.findUnique({
      where: { planId_metricKey: { planId: subscription.planId, metricKey } },
    });
    return entitlement?.limitValue ?? null;
  }

  /**
   * `inGracePeriod` is true only while a tenant is actually over quota on
   * some metric AND a grace deadline has been set AND that deadline hasn't
   * passed yet - i.e. they're in the window platform staff gave them to fix
   * it before enforcement (out of scope here) would kick in.
   */
  private graceInfo(gracePeriodEndsAt: Date | null, metrics: MetricUsage[]): GraceInfo {
    const anyOverQuota = metrics.some((m) => m.overQuota);
    if (!anyOverQuota || !gracePeriodEndsAt) return { inGracePeriod: false, graceDaysRemaining: null };

    const msRemaining = gracePeriodEndsAt.getTime() - Date.now();
    if (msRemaining <= 0) return { inGracePeriod: false, graceDaysRemaining: 0 };
    return { inGracePeriod: true, graceDaysRemaining: Math.ceil(msRemaining / MS_PER_DAY) };
  }
}

/** Strictly over, not merely at, the limit - using exactly up to the allowance isn't "over" yet. Null limit = unlimited, never over. */
function isOverQuota(currentValue: number, limitValue: number | null): boolean {
  return limitValue != null && currentValue > limitValue;
}
