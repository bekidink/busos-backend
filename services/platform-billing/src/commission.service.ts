import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { UpsertCommissionConfigDto } from './commission.dto.js';

@Injectable()
export class CommissionService {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Global default (platform-admin only) ----

  async getGlobalConfig() {
    const config = await this.prisma.commissionConfig.findFirst({ where: { tenantId: null } });
    if (!config) throw notFound('Global commission configuration');
    return config;
  }

  async upsertGlobalConfig(dto: UpsertCommissionConfigDto) {
    const existing = await this.prisma.commissionConfig.findFirst({ where: { tenantId: null } });
    const data = { ratePercentBps: dto.ratePercentBps, flatFeeCents: dto.flatFeeCents ?? 0 };
    if (existing) return this.prisma.commissionConfig.update({ where: { id: existing.id }, data });
    return this.prisma.commissionConfig.create({ data: { tenantId: null, ...data } });
  }

  // ---- Per-tenant override (platform-admin only) ----

  async getTenantOverride(tenantId: string) {
    const override = await this.prisma.commissionConfig.findUnique({ where: { tenantId } });
    if (!override) throw notFound('Commission override for this tenant');
    return override;
  }

  async upsertTenantOverride(tenantId: string, dto: UpsertCommissionConfigDto) {
    const existing = await this.prisma.commissionConfig.findUnique({ where: { tenantId } });
    const data = { ratePercentBps: dto.ratePercentBps, flatFeeCents: dto.flatFeeCents ?? 0 };
    if (existing) return this.prisma.commissionConfig.update({ where: { tenantId }, data });
    return this.prisma.commissionConfig.create({ data: { tenantId, ...data } });
  }

  async deleteTenantOverride(tenantId: string) {
    const existing = await this.prisma.commissionConfig.findUnique({ where: { tenantId } });
    if (!existing) throw notFound('Commission override for this tenant');
    await this.prisma.commissionConfig.delete({ where: { tenantId } });
    return { tenantId };
  }

  // ---- Effective rate (tenant-facing read-only) ----

  /** The override if one exists for this tenant, else the global default. Never 404s once a global default exists. */
  async getEffectiveConfig(tenantId: string) {
    const override = await this.prisma.commissionConfig.findUnique({ where: { tenantId } });
    if (override) return { ...override, source: 'tenant_override' as const };
    const global = await this.prisma.commissionConfig.findFirst({ where: { tenantId: null } });
    if (!global) throw notFound('Commission configuration');
    return { ...global, source: 'global_default' as const };
  }
}
