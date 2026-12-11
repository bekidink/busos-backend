import { Injectable, Logger } from '@nestjs/common';
import { badRequest, emitEvent, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { JournalPostingService } from './ledger/journal-posting.service.js';
import type {
  CloseCashierSessionDto,
  CreatePayoutDto,
  CreateSettlementDto,
  ListFinanceBookingsDto,
  ListFinanceRefundsDto,
  MarkPayoutPaidDto,
  OpenCashierSessionDto,
} from './finance.dto.js';

/** Rounding/timing noise below this is not worth flagging as a reconciliation discrepancy. */
const DISCREPANCY_THRESHOLD_CENTS = 100;

@Injectable()
export class FinanceService {
  private readonly logger = new Logger(FinanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
    private readonly journalPosting: JournalPostingService,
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

    const closed = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.cashierSession.update({
        where: { id: sessionId },
        data: { status: 'CLOSED', closingCashCents: dto.closingCashCents, expectedCashCents, varianceCents, closedAt },
      });
      await emitEvent(tx, 'finance-service', 'cashier-session.closed', sessionId, {
        tenantId,
        sessionId,
        branchId: session.branchId,
        varianceCents,
      });
      return updated;
    });

    // Ledger integration (additive, proof-of-integration for the new double-entry layer):
    // post Cash (debit) / Ticket Revenue (credit) for the cash actually captured this session,
    // i.e. `cashCaptured` above (payment records in the window) - NOT `dto.closingCashCents`,
    // which is the physically-counted drawer total and so also includes the opening float and
    // any counting variance, neither of which is revenue.
    //
    // Deliberately posted AFTER the cashier-session transaction commits, and wrapped so a
    // failure here is only logged, never thrown: the existing cashier-close flow (above) is a
    // well-established, must-keep-working path, and the ledger is new and additive. A bug in
    // posting must not be able to block a cashier from closing out their till. Any journal that
    // fails to post here can be posted later (e.g. a backfill job) once the cause is fixed -
    // posting is idempotent on (sourceType, sourceReference), so a retry is always safe.
    if (cashCaptured > 0) {
      try {
        await this.journalPosting.postJournal(tenantId, {
          effectiveDate: closedAt,
          sourceType: 'cashier_session',
          sourceReference: sessionId,
          lines: [
            { accountCode: '1000', debitCents: cashCaptured, description: 'Cashier session close - cash collected' },
            { accountCode: '4000', creditCents: cashCaptured, description: 'Cashier session close - ticket revenue' },
          ],
        });
      } catch (err) {
        this.logger.error(
          `Failed to post ledger journal for cashier session ${sessionId} close (cashCaptured=${cashCaptured}); cashier-close itself still succeeded.`,
          err instanceof Error ? err.stack : String(err),
        );
      }
    }

    return closed;
  }

  /** `from`/`to` are optional and additive (backs analytics-service's cashier-variance report via
   * the new `GET /internal/reporting/cashier-sessions` below) - the existing `GET
   * /cashier-sessions` listing passed no date filter before, so this doesn't change its behavior. */
  listSessions(tenantId: string, filters: { branchId?: string; status?: 'OPEN' | 'CLOSED'; from?: string; to?: string }) {
    const openedAt: { gte?: Date; lte?: Date } = {};
    if (filters.from) openedAt.gte = new Date(filters.from);
    if (filters.to) openedAt.lte = new Date(filters.to);

    return this.prisma.cashierSession.findMany({
      where: {
        tenantId,
        branchId: filters.branchId,
        status: filters.status,
        ...(filters.from || filters.to ? { openedAt } : {}),
      },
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

  /** `GET /finance/bookings` - filterable booking listing. Bookings live in booking-service's
   * own DB, so this delegates to its internal reporting endpoint (mirrors how getRevenueReport
   * above delegates to payment-service for payment data). */
  listBookingsReport(tenantId: string, filters: ListFinanceBookingsDto) {
    return this.peers.listBookingsForReport(tenantId, {
      branchId: filters.branchId,
      routeId: filters.routeId,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      name: filters.name,
      page: filters.page,
      limit: filters.limit,
    });
  }

  /** `GET /finance/refunds` - cross-booking refund management view, with bearer totals so
   * CUSTOMER/PLATFORM/TENANT attribution is directly reportable. */
  async listFinanceRefunds(tenantId: string, filters: ListFinanceRefundsDto) {
    const refunds = await this.peers.listRefunds(tenantId, {
      status: filters.status,
      branchId: filters.branchId,
      from: filters.dateFrom,
      to: filters.dateTo,
    });
    const totalsByBearer: Record<string, number> = {};
    let totalAmountCents = 0;
    for (const r of refunds) {
      totalAmountCents += r.amountCents;
      totalsByBearer[r.bearer] = (totalsByBearer[r.bearer] ?? 0) + r.amountCents;
    }
    return { items: refunds, summary: { count: refunds.length, totalAmountCents, totalsByBearer } };
  }

  /**
   * `GET /finance/reconciliation` - cross-references expected revenue (CONFIRMED bookings,
   * net of refunds owed/paid in the period) against what payment-service actually captured,
   * and flags a discrepancy when they diverge by more than rounding noise. Also breaks down
   * refunds by who bears them (CUSTOMER/PLATFORM/TENANT), so a tenant-absorbed refund showing
   * up as "missing" revenue is distinguishable from an unexplained shortfall.
   */
  async getReconciliationReport(tenantId: string, filters: { dateFrom: string; dateTo: string; branchId?: string }) {
    const [payments, bookingsPage, refunds] = await Promise.all([
      this.peers.listPayments(tenantId, { branchId: filters.branchId, from: filters.dateFrom, to: filters.dateTo }),
      this.peers.listBookingsForReport(tenantId, {
        branchId: filters.branchId,
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
        page: 1,
        limit: 1000,
      }),
      this.peers.listRefunds(tenantId, { branchId: filters.branchId, from: filters.dateFrom, to: filters.dateTo }),
    ]);

    const actualCapturedCents = payments.reduce((sum, p) => sum + p.amountCents, 0);
    const confirmedBookings = bookingsPage.items.filter((b) => b.status === 'CONFIRMED');
    const expectedRevenueCents = confirmedBookings.reduce((sum, b) => sum + b.totalAmountCents, 0);

    const refundedCents = refunds.reduce((sum, r) => sum + r.amountCents, 0);
    const refundsByBearer: Record<string, number> = {};
    for (const r of refunds) refundsByBearer[r.bearer] = (refundsByBearer[r.bearer] ?? 0) + r.amountCents;

    const netExpectedCents = expectedRevenueCents - refundedCents;
    const varianceCents = actualCapturedCents - netExpectedCents;

    return {
      from: filters.dateFrom,
      to: filters.dateTo,
      branchId: filters.branchId ?? null,
      expectedRevenueCents,
      refundedCents,
      netExpectedCents,
      actualCapturedCents,
      varianceCents,
      hasDiscrepancy: Math.abs(varianceCents) > DISCREPANCY_THRESHOLD_CENTS,
      bookingCount: confirmedBookings.length,
      paymentCount: payments.length,
      refundCount: refunds.length,
      refundsByBearer,
      // bookingsPage.meta.total may exceed what was scanned if there are more than 1000
      // confirmed+non-confirmed bookings in the window - surfaced so a caller can tell.
      bookingsScanned: bookingsPage.items.length,
      bookingsTotalInWindow: bookingsPage.meta.total,
    };
  }
}
