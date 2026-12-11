import { Injectable } from '@nestjs/common';
import { badRequest, notFound, type AuthUser } from '@busos/common';

import { PrismaService } from '../prisma.service.js';
import type {
  ComputeTaxQueryDto,
  CreateTaxJurisdictionDto,
  CreateTaxRateDto,
  ListTaxRatesDto,
  UpdateTaxJurisdictionDto,
  UpdateTaxRateDto,
} from './tax.dto.js';

/** Caller's management scope: their own tenant's jurisdictions, or (platform admin only, via the
 * `isSuperAdmin && !tenantId` convention used across the repo - never `isSuperAdmin` alone, since
 * the smoke-test super-admin also holds a real tenant membership) the null-tenant platform
 * defaults. `tenantId: null` here is a deliberate scope value (platform-default rows), distinct
 * from "no scope". */
export interface TaxScope {
  tenantId: string | null;
}

export interface AppliedTaxRate {
  taxRateId: string;
  name: string;
  ratePercent: number;
  taxAmountCents: number;
}

export interface TaxComputeResult {
  taxAmountCents: number;
  netAmountCents: number;
  grossAmountCents: number;
  appliedRates: AppliedTaxRate[];
  jurisdictionId: string | null;
  usedPlatformDefaultJurisdiction: boolean;
}

@Injectable()
export class TaxService {
  constructor(private readonly prisma: PrismaService) {}

  scopeFor(user: AuthUser): TaxScope {
    if (user.isSuperAdmin && !user.tenantId) return { tenantId: null };
    if (!user.tenantId) throw badRequest('tenant_required', 'This action requires an active tenant membership.');
    return { tenantId: user.tenantId };
  }

  // --- Jurisdictions ---------------------------------------------------

  createJurisdiction(scope: TaxScope, dto: CreateTaxJurisdictionDto) {
    return this.prisma.taxJurisdiction.create({
      data: {
        tenantId: scope.tenantId,
        name: dto.name,
        countryCode: dto.countryCode.toUpperCase(),
        isActive: dto.isActive ?? true,
      },
    });
  }

  listJurisdictions(scope: TaxScope) {
    return this.prisma.taxJurisdiction.findMany({
      where: { tenantId: scope.tenantId },
      orderBy: { createdAt: 'asc' },
      include: { rates: true },
    });
  }

  /** Fetches a jurisdiction, 404ing if it doesn't exist OR belongs to a different scope (a
   * tenant staff member must never be able to read/mutate the platform-default rows, or another
   * tenant's rows, by guessing an id - not-found rather than forbidden avoids confirming the id
   * exists at all). */
  private async getOwnedJurisdiction(scope: TaxScope, id: string) {
    const jurisdiction = await this.prisma.taxJurisdiction.findUnique({ where: { id } });
    if (!jurisdiction || jurisdiction.tenantId !== scope.tenantId) throw notFound('Tax jurisdiction');
    return jurisdiction;
  }

  async getJurisdiction(scope: TaxScope, id: string) {
    const jurisdiction = await this.getOwnedJurisdiction(scope, id);
    const rates = await this.prisma.taxRate.findMany({ where: { jurisdictionId: id }, orderBy: { effectiveFrom: 'desc' } });
    return { ...jurisdiction, rates };
  }

  async updateJurisdiction(scope: TaxScope, id: string, dto: UpdateTaxJurisdictionDto) {
    await this.getOwnedJurisdiction(scope, id);
    return this.prisma.taxJurisdiction.update({
      where: { id },
      data: {
        name: dto.name,
        countryCode: dto.countryCode ? dto.countryCode.toUpperCase() : undefined,
        isActive: dto.isActive,
      },
    });
  }

  async deleteJurisdiction(scope: TaxScope, id: string) {
    await this.getOwnedJurisdiction(scope, id);
    await this.prisma.taxJurisdiction.delete({ where: { id } });
    return { id, deleted: true };
  }

  // --- Rates -------------------------------------------------------------

  async createRate(scope: TaxScope, dto: CreateTaxRateDto) {
    await this.getOwnedJurisdiction(scope, dto.jurisdictionId);
    return this.prisma.taxRate.create({
      data: {
        jurisdictionId: dto.jurisdictionId,
        name: dto.name,
        ratePercent: dto.ratePercent,
        appliesToAccountCode: dto.appliesToAccountCode,
        effectiveFrom: new Date(dto.effectiveFrom),
        effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : null,
      },
    });
  }

  async listRates(scope: TaxScope, filters: ListTaxRatesDto) {
    if (filters.jurisdictionId) {
      await this.getOwnedJurisdiction(scope, filters.jurisdictionId);
      return this.prisma.taxRate.findMany({ where: { jurisdictionId: filters.jurisdictionId }, orderBy: { effectiveFrom: 'desc' } });
    }
    return this.prisma.taxRate.findMany({
      where: { jurisdiction: { tenantId: scope.tenantId } },
      orderBy: { effectiveFrom: 'desc' },
    });
  }

  private async getOwnedRate(scope: TaxScope, id: string) {
    const rate = await this.prisma.taxRate.findUnique({ where: { id }, include: { jurisdiction: true } });
    if (!rate || rate.jurisdiction.tenantId !== scope.tenantId) throw notFound('Tax rate');
    return rate;
  }

  async getRate(scope: TaxScope, id: string) {
    return this.getOwnedRate(scope, id);
  }

  async updateRate(scope: TaxScope, id: string, dto: UpdateTaxRateDto) {
    await this.getOwnedRate(scope, id);
    return this.prisma.taxRate.update({
      where: { id },
      data: {
        name: dto.name,
        ratePercent: dto.ratePercent,
        appliesToAccountCode: dto.appliesToAccountCode,
        effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : undefined,
        effectiveTo: dto.effectiveTo === undefined ? undefined : dto.effectiveTo ? new Date(dto.effectiveTo) : null,
      },
    });
  }

  async deleteRate(scope: TaxScope, id: string) {
    await this.getOwnedRate(scope, id);
    await this.prisma.taxRate.delete({ where: { id } });
    return { id, deleted: true };
  }

  // --- Compute -------------------------------------------------------------

  /**
   * Pure calculation, no side effects / no ledger posting. `amountCents` is treated as GROSS
   * (tax-inclusive) - the standard VAT-inclusive-pricing convention for consumer-facing
   * fares/tickets, where the price shown to the passenger already includes VAT. This endpoint
   * backs the tax out of that gross figure rather than adding tax on top of a net one:
   *
   *   totalRatePercent = sum of every applicable rate's ratePercent (additive/stacked, not
   *                       compounded - e.g. a 15% national + 2% local VAT is treated as 17%, not
   *                       1.15 * 1.02)
   *   netAmountCents   = round(amountCents / (1 + totalRatePercent / 100))
   *   taxAmountCents   = amountCents - netAmountCents
   *   grossAmountCents = amountCents (echoed back for symmetry with the net/tax split)
   *
   * Jurisdiction resolution: the tenant's own active TaxJurisdiction (oldest first, i.e. first
   * configured) if it has one, else the platform-default jurisdiction (tenantId null, isActive).
   * If neither exists, every amount is treated as untaxed (taxAmountCents 0) rather than erroring,
   * since "no tax configured yet" is a legitimate tenant state, not a client error.
   *
   * Rate applicability at `at` (defaults to now): effectiveFrom <= at AND (effectiveTo IS NULL OR
   * effectiveTo >= at), AND (appliesToAccountCode IS NULL OR matches the given accountCode). When
   * accountCode is omitted, only rates with a NULL appliesToAccountCode (apply-to-everything
   * rates) are considered - an account-specific rate never applies without the caller naming that
   * account.
   */
  async compute(query: ComputeTaxQueryDto): Promise<TaxComputeResult> {
    const asOf = query.at ? new Date(query.at) : new Date();

    let jurisdiction = await this.prisma.taxJurisdiction.findFirst({
      where: { tenantId: query.tenantId, isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    let usedPlatformDefaultJurisdiction = false;
    if (!jurisdiction) {
      jurisdiction = await this.prisma.taxJurisdiction.findFirst({
        where: { tenantId: null, isActive: true },
        orderBy: { createdAt: 'asc' },
      });
      usedPlatformDefaultJurisdiction = jurisdiction !== null;
    }

    if (!jurisdiction) {
      return {
        taxAmountCents: 0,
        netAmountCents: query.amountCents,
        grossAmountCents: query.amountCents,
        appliedRates: [],
        jurisdictionId: null,
        usedPlatformDefaultJurisdiction: false,
      };
    }

    const rates = await this.prisma.taxRate.findMany({
      where: {
        jurisdictionId: jurisdiction.id,
        effectiveFrom: { lte: asOf },
        AND: [
          { OR: [{ effectiveTo: null }, { effectiveTo: { gte: asOf } }] },
          query.accountCode
            ? { OR: [{ appliesToAccountCode: null }, { appliesToAccountCode: query.accountCode }] }
            : { appliesToAccountCode: null },
        ],
      },
      orderBy: { effectiveFrom: 'asc' },
    });

    if (rates.length === 0) {
      return {
        taxAmountCents: 0,
        netAmountCents: query.amountCents,
        grossAmountCents: query.amountCents,
        appliedRates: [],
        jurisdictionId: jurisdiction.id,
        usedPlatformDefaultJurisdiction,
      };
    }

    const ratePercents = rates.map((r) => Number(r.ratePercent));
    const totalRatePercent = ratePercents.reduce((sum, p) => sum + p, 0);

    const netAmountCents = Math.round(query.amountCents / (1 + totalRatePercent / 100));
    const taxAmountCents = query.amountCents - netAmountCents;

    // Allocate taxAmountCents across the individual rates proportionally, with the last rate
    // absorbing the rounding remainder so the parts always sum exactly to taxAmountCents.
    const appliedRates: AppliedTaxRate[] = [];
    let allocated = 0;
    rates.forEach((rate, index) => {
      const ratePercent = Number(rate.ratePercent);
      const isLast = index === rates.length - 1;
      const portion = isLast ? taxAmountCents - allocated : Math.round(netAmountCents * (ratePercent / 100));
      allocated += portion;
      appliedRates.push({ taxRateId: rate.id, name: rate.name, ratePercent, taxAmountCents: portion });
    });

    return {
      taxAmountCents,
      netAmountCents,
      grossAmountCents: query.amountCents,
      appliedRates,
      jurisdictionId: jurisdiction.id,
      usedPlatformDefaultJurisdiction,
    };
  }
}
