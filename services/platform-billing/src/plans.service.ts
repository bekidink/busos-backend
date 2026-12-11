import { Injectable } from '@nestjs/common';
import { conflict, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { AssignSubscriptionDto, CreatePlanDto, UpdatePlanDto } from './plans.dto.js';

@Injectable()
export class PlansService {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Plan CRUD (platform-admin only) ----

  createPlan(dto: CreatePlanDto) {
    return this.prisma.plan.create({ data: dto });
  }

  listPlans() {
    return this.prisma.plan.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async getPlan(planId: string) {
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) throw notFound('Plan');
    return plan;
  }

  async updatePlan(planId: string, dto: UpdatePlanDto) {
    await this.getPlan(planId);
    return this.prisma.plan.update({ where: { id: planId }, data: dto });
  }

  async deletePlan(planId: string) {
    await this.getPlan(planId);
    const inUse = await this.prisma.tenantSubscription.findFirst({ where: { planId } });
    if (inUse) throw conflict('plan_in_use', 'This plan has active tenant subscriptions and cannot be deleted.');
    await this.prisma.plan.delete({ where: { id: planId } });
    return { id: planId };
  }

  // ---- Tenant subscription (platform-admin assigns, tenant reads its own) ----

  async assignSubscription(tenantId: string, dto: AssignSubscriptionDto) {
    await this.getPlan(dto.planId);
    const existing = await this.prisma.tenantSubscription.findUnique({ where: { tenantId } });
    const data = {
      planId: dto.planId,
      status: dto.status ?? 'ACTIVE',
      startedAt: new Date(),
      renewsAt: dto.renewsAt ?? null,
      canceledAt: dto.status === 'CANCELED' ? new Date() : null,
    };
    if (existing) {
      return this.prisma.tenantSubscription.update({ where: { tenantId }, data, include: { plan: true } });
    }
    return this.prisma.tenantSubscription.create({ data: { tenantId, ...data }, include: { plan: true } });
  }

  async getTenantSubscription(tenantId: string) {
    const subscription = await this.prisma.tenantSubscription.findUnique({ where: { tenantId }, include: { plan: true } });
    if (!subscription) throw notFound('Subscription');
    return subscription;
  }
}
