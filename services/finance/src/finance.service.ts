import { Injectable } from '@nestjs/common';
import { badRequest, emitEvent, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type {
  CloseCashierSessionDto,
  CreatePayoutDto,
  CreateSettlementDto,
  CreateTenantInvoiceDto,
  MarkPayoutPaidDto,
  OpenCashierSessionDto,
} from './finance.dto.js';

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  // ---- Cashier sessions (Release 1: cash closing) ----

  async openSession(tenantId: string, userId: string, dto: OpenCashierSessionDto) {
    const existingOpen = await this.prisma.cashierSession.findFirst({
      where: { tenantId, branchId: dto.branchId, userId, status: 'OPEN' },
    });
    if (existingOpen) throw badRequest('session_already_open', 'You already have an open cashier session at this branch.');

    return this.prisma.cashierSession.create({
      data: { tenantId, branchId: dto.branchId, userId, openingFloatCents: dto.openingFloatCents },
    });
  }

  async closeSession(tenantId: string, sessionId: string, dto: CloseCashierSessionDto) {
    const session = await this.prisma.cashierSession.findFirst({ where: { id: sessionId, tenantId } });
    if (!session) throw notFound('Cashier session');
    if (session.status === 'CLOSED') throw badRequest('already_closed', 'This session is already closed.');

    const closedAt = new Date();
    const payments = await this.peers.listPayments(tenantId, {
      branchId: session.branchId,
      from: session.openedAt.toISOString(),
      to: closedAt.toISOString(),
      method: 'CASH',
    });
    const cashCaptured = payments.reduce((sum, p) => sum + p.amountCents, 0);
    const expectedCashCents = session.openingFloatCents + cashCaptured;
    const varianceCents = dto.closingCashCents - expectedCashCents;

    return this.prisma.$transaction(async (tx) => {
      const closed = await tx.cashierSession.update({
        where: { id: sessionId },
        data: { status: 'CLOSED', closingCashCents: dto.closingCashCents, expectedCashCents, varianceCents, closedAt },
      });
      await emitEvent(tx, 'finance-service', 'cashier-session.closed', sessionId, {
        tenantId,
        sessionId,
        branchId: session.branchId,
        varianceCents,
      });
      return closed;
    });
  }

  listSessions(tenantId: string, filters: { branchId?: string; status?: 'OPEN' | 'CLOSED' }) {
    return this.prisma.cashierSession.findMany({
      where: { tenantId, branchId: filters.branchId, status: filters.status },
      orderBy: { openedAt: 'desc' },
    });
  }

  // ---- Trip settlement sheets (Release 1) ----

  async createSettlement(tenantId: string, dto: CreateSettlementDto) {
    const existing = await this.prisma.tripSettlement.findUnique({ where: { tripId: dto.tripId } });
    if (existing) throw badRequest('already_settled', 'This trip already has a settlement sheet.');

    const payments = await this.peers.listPaymentsForTrip(tenantId, dto.tripId);
    const totalRevenueCents = payments.reduce((sum, p) => sum + p.amountCents, 0);
    const vehicleOwnerShareCents = Math.round((totalRevenueCents * dto.vehicleOwnerShareBps) / 10_000);
    const operatorShareCents = totalRevenueCents - vehicleOwnerShareCents;

    return this.prisma.tripSettlement.create({
      data: {
        tenantId,
        tripId: dto.tripId,
        vehicleId: dto.vehicleId,
        totalRevenueCents,
        vehicleOwnerShareBps: dto.vehicleOwnerShareBps,
        vehicleOwnerShareCents,
        operatorShareCents,
      },
    });
  }

  listSettlements(tenantId: string, filters: { vehicleId?: string; status?: 'DRAFT' | 'FINAL' }) {
    return this.prisma.tripSettlement.findMany({
      where: { tenantId, vehicleId: filters.vehicleId, status: filters.status },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ---- Vehicle-owner payouts (Release 1) ----

  async createPayout(tenantId: string, dto: CreatePayoutDto) {
    const settlements = await this.prisma.tripSettlement.findMany({
      where: {
        tenantId,
        vehicleId: dto.vehicleId,
        payoutId: null,
        createdAt: { gte: new Date(dto.periodStart), lte: new Date(dto.periodEnd) },
      },
    });
    if (settlements.length === 0) {
      throw badRequest('no_settlements', 'No un-paid-out settlements found for this vehicle in that period.');
    }
    const amountCents = settlements.reduce((sum, s) => sum + s.vehicleOwnerShareCents, 0);

    return this.prisma.$transaction(async (tx) => {
      const payout = await tx.vehicleOwnerPayout.create({
        data: {
          tenantId,
          vehicleId: dto.vehicleId,
          periodStart: new Date(dto.periodStart),
          periodEnd: new Date(dto.periodEnd),
          amountCents,
        },
      });
      await tx.tripSettlement.updateMany({
        where: { id: { in: settlements.map((s) => s.id) } },
        data: { payoutId: payout.id, status: 'FINAL' },
      });
      return payout;
    });
  }

  listPayouts(tenantId: string, filters: { vehicleId?: string; status?: 'PENDING' | 'PAID' }) {
    return this.prisma.vehicleOwnerPayout.findMany({
      where: { tenantId, vehicleId: filters.vehicleId, status: filters.status },
      include: { settlements: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async markPayoutPaid(tenantId: string, payoutId: string, dto: MarkPayoutPaidDto) {
    const payout = await this.prisma.vehicleOwnerPayout.findFirst({ where: { id: payoutId, tenantId } });
    if (!payout) throw notFound('Payout');
    if (payout.status === 'PAID') return payout;
    return this.prisma.vehicleOwnerPayout.update({
      where: { id: payoutId },
      data: { status: 'PAID', paidAt: new Date(), reference: dto.reference },
    });
  }

  // ---- Tenant billing (the platform's own SaaS fee on the operator) ----

  createTenantInvoice(tenantId: string, dto: CreateTenantInvoiceDto) {
    return this.prisma.tenantInvoice.create({
      data: { tenantId, periodStart: new Date(dto.periodStart), periodEnd: new Date(dto.periodEnd), amountCents: dto.amountCents },
    });
  }

  listTenantInvoices(tenantId: string) {
    return this.prisma.tenantInvoice.findMany({ where: { tenantId }, orderBy: { periodStart: 'desc' } });
  }

  async markInvoicePaid(tenantId: string, invoiceId: string) {
    const invoice = await this.prisma.tenantInvoice.findFirst({ where: { id: invoiceId, tenantId } });
    if (!invoice) throw notFound('Invoice');
    return this.prisma.tenantInvoice.update({ where: { id: invoiceId }, data: { status: 'PAID', paidAt: new Date() } });
  }

  // ---- Reporting ----

  /** Revenue for a period, broken down by payment method and by branch. */
  async getRevenueReport(tenantId: string, filters: { branchId?: string; from: string; to: string }) {
    const payments = await this.peers.listPayments(tenantId, filters);

    const byMethod: Record<string, number> = {};
    const byBranch: Record<string, number> = {};
    let totalCents = 0;
    for (const p of payments) {
      totalCents += p.amountCents;
      byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amountCents;
      const branchKey = p.branchId ?? 'unassigned';
      byBranch[branchKey] = (byBranch[branchKey] ?? 0) + p.amountCents;
    }

    return { from: filters.from, to: filters.to, totalCents, transactionCount: payments.length, byMethod, byBranch };
  }
}
