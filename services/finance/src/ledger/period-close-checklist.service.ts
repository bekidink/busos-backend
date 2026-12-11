import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError, badRequest, notFound } from '@busos/common';

import { PrismaService } from '../prisma.service.js';
import { FinanceService } from '../finance.service.js';
import { PERIOD_CLOSE_CHECKLIST_ITEMS, type PeriodCloseChecklistItemValue, type UpdateCloseChecklistItemDto } from './ledger.dto.js';
import type { PeriodCloseChecklistStatus } from '../generated/prisma/client.js';

/** Rounding/timing noise below this is not worth flagging as a reconciliation discrepancy -
 * mirrors FinanceService.DISCREPANCY_THRESHOLD_CENTS (kept private there). */
const DISCREPANCY_THRESHOLD_CENTS = 100;

export interface ChecklistResult {
  item: PeriodCloseChecklistItemValue;
  status: PeriodCloseChecklistStatus;
  note: string | null;
  checkedAt: Date | null;
  checkedByUserId: string | null;
}

/**
 * Period-close readiness checklist. Formalizes the "period close" workflow the PRD calls for on
 * top of AccountingPeriodsService's existing mechanical lock: ALL_CASHIER_SESSIONS_CLOSED,
 * ALL_JOURNALS_BALANCED and NO_UNRESOLVED_RECONCILIATION_VARIANCES are recomputed from live state
 * on every GET .../close-readiness call (and persisted back, same recompute-and-upsert pattern as
 * scheduling's SchedulingService.computeReadiness) UNLESS a staff member has set the row to
 * ACKNOWLEDGED, which sticks - the finance equivalent of that other checklist's NOT_APPLICABLE
 * override. TRIAL_BALANCE_REVIEWED has no automatic check in this release and is manual-only,
 * defaulting PENDING; it can only be advanced via the PATCH endpoint.
 *
 * Writes are skipped entirely when the period has zero checklist rows at all (predates this
 * feature, created before the migration that added PeriodCloseChecklistItem) - merely viewing
 * readiness must never backfill rows and pull an old period under the lock gate; only an
 * explicit PATCH .../close-checklist/:item does that. New periods are seeded with all 4 rows at
 * creation time (see AccountingPeriodsService.createPeriod), so this only matters for periods
 * that predate this feature.
 */
@Injectable()
export class PeriodCloseChecklistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly financeService: FinanceService,
  ) {}

  /** Seeds all 4 checklist rows as PENDING for a newly created period. */
  seedForNewPeriod(periodId: string) {
    return this.prisma.periodCloseChecklistItem.createMany({
      data: PERIOD_CLOSE_CHECKLIST_ITEMS.map((item) => ({ periodId, item })),
      skipDuplicates: true,
    });
  }

  async computeCloseReadiness(tenantId: string, periodId: string) {
    const period = await this.prisma.accountingPeriod.findFirst({ where: { id: periodId, tenantId } });
    if (!period) throw notFound('Accounting period');

    const rows = await this.prisma.periodCloseChecklistItem.findMany({ where: { periodId } });
    const byItem = new Map(rows.map((r) => [r.item, r]));
    const hasChecklist = rows.length > 0;

    const [openSessions, journalTotals, reconciliation] = await Promise.all([
      this.prisma.cashierSession.findMany({
        where: { tenantId, status: 'OPEN', openedAt: { lte: period.endDate } },
        select: { id: true, branchId: true, userId: true, openedAt: true },
      }),
      this.sumJournalTotalsInRange(tenantId, period.startDate, period.endDate),
      this.financeService.getReconciliationReport(tenantId, {
        dateFrom: period.startDate.toISOString(),
        dateTo: period.endDate.toISOString(),
      }),
    ]);

    const cashierSessionsComputed =
      openSessions.length === 0
        ? { status: 'PASSED' as const, note: 'No cashier session is still open with activity on or before this period\'s end date.' }
        : {
            status: 'FAILED' as const,
            note: `${openSessions.length} cashier session(s) still open with activity in or before this period: ${openSessions
              .map((s) => s.id)
              .join(', ')}.`,
          };

    const journalsBalancedComputed =
      journalTotals.debitCents === journalTotals.creditCents
        ? {
            status: 'PASSED' as const,
            note: `Sanity check re-verified: total debits (${journalTotals.debitCents}) equal total credits (${journalTotals.creditCents}) across ${journalTotals.journalCount} journal(s) in this period.`,
          }
        : {
            status: 'FAILED' as const,
            note: `Total debits (${journalTotals.debitCents}) do not equal total credits (${journalTotals.creditCents}) across journals in this period - this should never happen given the posting invariant and indicates a data integrity problem.`,
          };

    // NOTE: the reconciliation report (FinanceService.getReconciliationReport) has no persisted
    // "variance item" with a resolved/unresolved distinction - it computes one aggregate
    // actual-vs-expected variance for the date range on every call. So this check currently just
    // reports whether that aggregate variance exceeds the noise threshold for the period, not a
    // true resolved/unresolved split of individual variances. Document this clearly rather than
    // pretending it's more precise than it is.
    const reconciliationComputed = !reconciliation.hasDiscrepancy
      ? {
          status: 'PASSED' as const,
          note: `No reconciliation discrepancy over the ${DISCREPANCY_THRESHOLD_CENTS}-cent noise threshold for this period (variance: ${reconciliation.varianceCents} cents). Note: this reflects the aggregate reconciliation variance for the period, not a resolved/unresolved split of individual variances (no such concept exists yet).`,
        }
      : {
          status: 'FAILED' as const,
          note: `Reconciliation variance of ${reconciliation.varianceCents} cents exceeds the ${DISCREPANCY_THRESHOLD_CENTS}-cent noise threshold for this period. Note: this is the aggregate variance, not a resolved/unresolved split of individual variances (no such concept exists yet) - any non-zero-beyond-noise variance is treated as FAILED.`,
        };

    const items: ChecklistResult[] = [
      await this.recomputeAutoItem(periodId, 'ALL_CASHIER_SESSIONS_CLOSED', byItem.get('ALL_CASHIER_SESSIONS_CLOSED'), hasChecklist, cashierSessionsComputed),
      await this.recomputeAutoItem(periodId, 'ALL_JOURNALS_BALANCED', byItem.get('ALL_JOURNALS_BALANCED'), hasChecklist, journalsBalancedComputed),
      await this.recomputeAutoItem(
        periodId,
        'NO_UNRESOLVED_RECONCILIATION_VARIANCES',
        byItem.get('NO_UNRESOLVED_RECONCILIATION_VARIANCES'),
        hasChecklist,
        reconciliationComputed,
      ),
      this.manualItem(byItem.get('TRIAL_BALANCE_REVIEWED')),
    ];

    const allClear = items.every((i) => i.status === 'PASSED' || i.status === 'ACKNOWLEDGED');
    return { periodId, hasChecklist, allClear, items };
  }

  /** Sanity re-verification of the balanced-entry invariant for ALL_JOURNALS_BALANCED: sums
   * debit/credit across every JournalLine whose Journal falls in [startDate, endDate], by
   * effectiveDate rather than by Journal.periodId (a journal posted before this period existed
   * may never have had periodId backfilled, so effectiveDate is the reliable range key). */
  private async sumJournalTotalsInRange(tenantId: string, startDate: Date, endDate: Date) {
    const lines = await this.prisma.journalLine.findMany({
      where: { journal: { tenantId, effectiveDate: { gte: startDate, lte: endDate } } },
      select: { debitCents: true, creditCents: true, journalId: true },
    });
    const debitCents = lines.reduce((sum, l) => sum + l.debitCents, 0);
    const creditCents = lines.reduce((sum, l) => sum + l.creditCents, 0);
    const journalCount = new Set(lines.map((l) => l.journalId)).size;
    return { debitCents, creditCents, journalCount };
  }

  /** Shared recompute for the three items derived from live state - same pattern as scheduling's
   * SchedulingService.recomputeAutoItem. */
  private async recomputeAutoItem(
    periodId: string,
    item: PeriodCloseChecklistItemValue,
    existing: { status: PeriodCloseChecklistStatus; note: string | null; checkedAt: Date | null; checkedByUserId: string | null } | undefined,
    persist: boolean,
    computed: { status: 'PASSED' | 'FAILED'; note: string },
  ): Promise<ChecklistResult> {
    // A human-set ACKNOWLEDGED always sticks - it's an explicit "I've reviewed this and I'm
    // proceeding anyway" call that a background recompute must never silently overwrite.
    if (existing?.status === 'ACKNOWLEDGED') {
      return {
        item,
        status: 'ACKNOWLEDGED',
        note: existing.note,
        checkedAt: existing.checkedAt,
        checkedByUserId: existing.checkedByUserId,
      };
    }

    if (!persist) {
      return { item, status: computed.status, note: computed.note, checkedAt: null, checkedByUserId: null };
    }

    const checkedAt = new Date();
    const row = await this.prisma.periodCloseChecklistItem.upsert({
      where: { periodId_item: { periodId, item } },
      create: { periodId, item, status: computed.status, note: computed.note, checkedAt, checkedByUserId: null },
      update: { status: computed.status, note: computed.note, checkedAt, checkedByUserId: null },
    });
    return { item, status: row.status, note: row.note, checkedAt: row.checkedAt, checkedByUserId: row.checkedByUserId };
  }

  /** TRIAL_BALANCE_REVIEWED: no automatic check exists, so never recomputed here - whatever is
   * stored stands, defaulting to PENDING (not persisted) for a period with no row for this item
   * yet. */
  private manualItem(
    existing: { status: PeriodCloseChecklistStatus; note: string | null; checkedAt: Date | null; checkedByUserId: string | null } | undefined,
  ): ChecklistResult {
    if (existing) {
      return {
        item: 'TRIAL_BALANCE_REVIEWED',
        status: existing.status,
        note: existing.note,
        checkedAt: existing.checkedAt,
        checkedByUserId: existing.checkedByUserId,
      };
    }
    return {
      item: 'TRIAL_BALANCE_REVIEWED',
      status: 'PENDING',
      note: 'Manual-only check: no automatic verification exists. A staff member must review the trial balance and mark this PASSED or ACKNOWLEDGED via PATCH .../close-checklist/TRIAL_BALANCE_REVIEWED.',
      checkedAt: null,
      checkedByUserId: null,
    };
  }

  /** PATCH /finance/ledger/accounting-periods/:id/close-checklist/:item - ordinary
   * data-correction action: sets one checklist item's status (including ACKNOWLEDGED), always
   * with a note explaining the basis, same as scheduling's PATCH /readiness/:item. This is also
   * the only way to advance TRIAL_BALANCE_REVIEWED, which has no automatic check at all. */
  async updateChecklistItem(tenantId: string, periodId: string, itemRaw: string, userId: string, dto: UpdateCloseChecklistItemDto) {
    const period = await this.prisma.accountingPeriod.findFirst({ where: { id: periodId, tenantId } });
    if (!period) throw notFound('Accounting period');

    if (!(PERIOD_CLOSE_CHECKLIST_ITEMS as readonly string[]).includes(itemRaw)) {
      throw badRequest('invalid_item', `Unknown checklist item: ${itemRaw}`);
    }
    const item = itemRaw as PeriodCloseChecklistItemValue;

    return this.prisma.periodCloseChecklistItem.upsert({
      where: { periodId_item: { periodId, item } },
      create: { periodId, item, status: dto.status, note: dto.note, checkedAt: new Date(), checkedByUserId: userId },
      update: { status: dto.status, note: dto.note, checkedAt: new Date(), checkedByUserId: userId },
    });
  }

  /**
   * Gate consulted by AccountingPeriodsService.lockPeriod. Refreshes readiness, then requires
   * every item PASSED or ACKNOWLEDGED - no bypass. Returns `null` (nothing to block on) when the
   * period has zero checklist rows at all, for backward compatibility with periods created before
   * this feature existed.
   */
  async assertReadyToLock(tenantId: string, periodId: string): Promise<void> {
    const readiness = await this.computeCloseReadiness(tenantId, periodId);
    if (!readiness.hasChecklist) return; // backward-compat: predates this feature, skip the gate.

    const incomplete = readiness.items.filter((i) => i.status !== 'PASSED' && i.status !== 'ACKNOWLEDGED');
    if (incomplete.length > 0) {
      throw new AppError(
        HttpStatus.CONFLICT,
        'close_checklist_incomplete',
        'Not every period-close checklist item has passed or been acknowledged yet.',
        { incompleteItems: incomplete.map((i) => ({ item: i.item, status: i.status, note: i.note })) },
      );
    }
  }
}
