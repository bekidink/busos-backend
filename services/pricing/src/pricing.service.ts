import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type { CreateFareModifierDto, CreateFareRuleDto, CreatePromoCodeDto, QuoteDto, UpdateFareModifierDto } from './pricing.dto.js';

@Injectable()
export class PricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  // ---- Fare rules ----

  async createFareRule(tenantId: string, dto: CreateFareRuleDto) {
    const existing = await this.prisma.fareRule.findUnique({ where: { tenantId_routeId: { tenantId, routeId: dto.routeId } } });
    if (existing) {
      return this.prisma.fareRule.update({
        where: { id: existing.id },
        data: { baseFareCents: dto.baseFareCents, perKmCents: dto.perKmCents ?? 0, active: true },
      });
    }
    return this.prisma.fareRule.create({
      data: { tenantId, routeId: dto.routeId, baseFareCents: dto.baseFareCents, perKmCents: dto.perKmCents ?? 0 },
    });
  }

  listFareRules(tenantId: string) {
    return this.prisma.fareRule.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' } });
  }

  async deactivateFareRule(tenantId: string, fareRuleId: string) {
    const rule = await this.prisma.fareRule.findFirst({ where: { id: fareRuleId, tenantId } });
    if (!rule) throw notFound('Fare rule');
    return this.prisma.fareRule.update({ where: { id: fareRuleId }, data: { active: false } });
  }

  // ---- Fare modifiers (seasonal / weekend pricing) ----

  createFareModifier(tenantId: string, dto: CreateFareModifierDto) {
    if (dto.kind === 'DAYS_OF_WEEK' && !dto.daysOfWeek?.length) {
      throw badRequest('days_of_week_required', 'A DAYS_OF_WEEK modifier needs at least one day.');
    }
    return this.prisma.fareModifier.create({
      data: {
        tenantId,
        routeId: dto.routeId,
        name: dto.name,
        kind: dto.kind,
        daysOfWeek: dto.daysOfWeek ?? [],
        validFrom: dto.validFrom ? new Date(dto.validFrom) : undefined,
        validTo: dto.validTo ? new Date(dto.validTo) : undefined,
        multiplierBps: dto.multiplierBps,
      },
    });
  }

  listFareModifiers(tenantId: string, routeId?: string) {
    return this.prisma.fareModifier.findMany({
      where: { tenantId, ...(routeId ? { routeId } : {}) },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateFareModifier(tenantId: string, fareModifierId: string, dto: UpdateFareModifierDto) {
    const existing = await this.prisma.fareModifier.findFirst({ where: { id: fareModifierId, tenantId } });
    if (!existing) throw notFound('Fare modifier');
    return this.prisma.fareModifier.update({
      where: { id: fareModifierId },
      data: {
        name: dto.name,
        daysOfWeek: dto.daysOfWeek,
        validFrom: dto.validFrom ? new Date(dto.validFrom) : dto.validFrom,
        validTo: dto.validTo ? new Date(dto.validTo) : dto.validTo,
        multiplierBps: dto.multiplierBps,
        active: dto.active,
      },
    });
  }

  async deleteFareModifier(tenantId: string, fareModifierId: string) {
    const existing = await this.prisma.fareModifier.findFirst({ where: { id: fareModifierId, tenantId } });
    if (!existing) throw notFound('Fare modifier');
    await this.prisma.fareModifier.delete({ where: { id: fareModifierId } });
    return { id: fareModifierId, deleted: true };
  }

  /** Combined multiplier (10000 = no change) from every active modifier matching this route/date. */
  private async fareModifierMultiplier(tenantId: string, routeId: string, travelDate: Date): Promise<{ multiplierBps: number; applied: string[] }> {
    const candidates = await this.prisma.fareModifier.findMany({
      where: { tenantId, active: true, OR: [{ routeId }, { routeId: null }] },
    });
    const weekday = travelDate.getDay();
    let multiplierBps = 10_000;
    const applied: string[] = [];
    for (const m of candidates) {
      const matches =
        m.kind === 'DATE_RANGE'
          ? (!m.validFrom || m.validFrom <= travelDate) && (!m.validTo || m.validTo >= travelDate)
          : m.daysOfWeek.includes(weekday);
      if (!matches) continue;
      multiplierBps = Math.round((multiplierBps * m.multiplierBps) / 10_000);
      applied.push(m.name);
    }
    return { multiplierBps, applied };
  }

  // ---- Promo codes ----

  createPromoCode(tenantId: string, dto: CreatePromoCodeDto) {
    return this.prisma.promoCode.create({
      data: {
        tenantId,
        code: dto.code.toUpperCase(),
        routeId: dto.routeId,
        discountBps: dto.discountBps ?? 0,
        discountCents: dto.discountCents ?? 0,
        maxRedemptions: dto.maxRedemptions,
        validFrom: dto.validFrom ? new Date(dto.validFrom) : undefined,
        validTo: dto.validTo ? new Date(dto.validTo) : undefined,
      },
    });
  }

  listPromoCodes(tenantId: string, routeId?: string) {
    return this.prisma.promoCode.findMany({ where: { tenantId, ...(routeId ? { routeId } : {}) }, orderBy: { createdAt: 'desc' } });
  }

  async deactivatePromoCode(tenantId: string, promoCodeId: string) {
    const promo = await this.prisma.promoCode.findFirst({ where: { id: promoCodeId, tenantId } });
    if (!promo) throw notFound('Promo code');
    return this.prisma.promoCode.update({ where: { id: promoCodeId }, data: { active: false } });
  }

  /** Public, for the booking site's "current deals" list - only codes a passenger could actually redeem right now. */
  async listActivePromoCodes(tenantId: string) {
    const now = new Date();
    const promos = await this.prisma.promoCode.findMany({
      where: {
        tenantId,
        active: true,
        OR: [{ validFrom: null }, { validFrom: { lte: now } }],
      },
      orderBy: { createdAt: 'desc' },
    });
    return promos
      .filter((p) => (!p.validTo || p.validTo >= now) && (p.maxRedemptions == null || p.redemptionCount < p.maxRedemptions))
      .map((p) => ({ code: p.code, discountBps: p.discountBps, discountCents: p.discountCents, validTo: p.validTo }));
  }

  // ---- Quoting ----

  /**
   * `consume` is true only for Booking's internal call, so redemption counts
   * only move on a real booking attempt, not on a passenger's online preview.
   */
  async quote(tenantId: string, dto: QuoteDto, consume: boolean) {
    const rule = await this.prisma.fareRule.findUnique({
      where: { tenantId_routeId: { tenantId, routeId: dto.routeId } },
    });

    let baseAmountCents: number;
    let breakdown: Record<string, unknown>;
    let currency = 'ETB';

    if (rule?.active) {
      const route = await this.peers.getRoute(tenantId, dto.routeId);
      const fromStop = route.stops.find((s) => s.stopId === dto.fromStopId);
      const toStop = route.stops.find((s) => s.stopId === dto.toStopId);
      if (!fromStop || !toStop) throw badRequest('stop_not_on_route', 'One of the given stops is not on this route.');

      const distanceKm = Math.abs(toStop.distanceFromOriginKm - fromStop.distanceFromOriginKm);
      const perSeatCents = rule.baseFareCents + Math.round(rule.perKmCents * distanceKm);
      baseAmountCents = perSeatCents * dto.seatCount;
      currency = rule.currency;
      breakdown = { fareRuleApplied: true, baseFareCents: rule.baseFareCents, perKmCents: rule.perKmCents, distanceKm, perSeatCents };
    } else {
      baseAmountCents = dto.fallbackFareCentsPerSeat * dto.seatCount;
      breakdown = { fareRuleApplied: false, perSeatCents: dto.fallbackFareCentsPerSeat };
    }

    // Seasonal/weekend surcharge or discount, applied before any promo code (see QuoteDto.travelDate).
    const travelDate = dto.travelDate ? new Date(dto.travelDate) : new Date();
    const { multiplierBps, applied } = await this.fareModifierMultiplier(tenantId, dto.routeId, travelDate);
    if (multiplierBps !== 10_000) {
      baseAmountCents = Math.round((baseAmountCents * multiplierBps) / 10_000);
    }
    breakdown = { ...breakdown, fareModifiersApplied: applied, fareModifierMultiplierBps: multiplierBps };

    let discountCents = 0;
    let promoApplied = false;

    if (dto.promoCode) {
      const promo = await this.prisma.promoCode.findUnique({
        where: { tenantId_code: { tenantId, code: dto.promoCode.toUpperCase() } },
      });
      const now = new Date();
      const valid =
        !!promo &&
        promo.active &&
        (!promo.routeId || promo.routeId === dto.routeId) &&
        (!promo.validFrom || promo.validFrom <= now) &&
        (!promo.validTo || promo.validTo >= now) &&
        (promo.maxRedemptions == null || promo.redemptionCount < promo.maxRedemptions);

      if (!valid || !promo) throw badRequest('promo_invalid', 'That promo code is not valid for this booking.');

      discountCents = promo.discountCents + Math.round((baseAmountCents * promo.discountBps) / 10_000);
      promoApplied = true;
      if (consume) {
        await this.prisma.promoCode.update({ where: { id: promo.id }, data: { redemptionCount: { increment: 1 } } });
      }
    }

    const amountCents = Math.max(0, baseAmountCents - discountCents);
    return { amountCents, currency, breakdown: { ...breakdown, seatCount: dto.seatCount, discountCents, promoApplied } };
  }
}
