import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { PrismaService } from '../prisma.service.js';
import { PeriodCloseChecklistService } from './period-close-checklist.service.js';

@Injectable()
export class AccountingPeriodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly closeChecklist: PeriodCloseChecklistService,
  ) {}

  async createPeriod(tenantId: string, input: { startDate: string; endDate: string }) {
    const startDate = new Date(input.startDate);
    const endDate = new Date(input.endDate);
    if (endDate <= startDate) throw badRequest('invalid_period', 'endDate must be after startDate.');

    const period = await this.prisma.accountingPeriod.create({ data: { tenantId, startDate, endDate } });
    // Seed the period-close checklist (4 rows, all PENDING) so this period is subject to the
    // close-readiness gate in lockPeriod below. A period created before this feature existed has
    // zero rows and is exempt - see PeriodCloseChecklistService doc comment.
    await this.closeChecklist.seedForNewPeriod(period.id);
    return period;
  }

  listPeriods(tenantId: string) {
    return this.prisma.accountingPeriod.findMany({ where: { tenantId }, orderBy: { startDate: 'desc' } });
  }

  /**
   * Locks a period so no new journal may be posted with an effectiveDate inside it (enforced in
   * JournalPostingService). On top of that mechanical lock, this now requires every
   * PeriodCloseChecklistItem to be PASSED or ACKNOWLEDGED first (see PeriodCloseChecklistService
   * - ALL_CASHIER_SESSIONS_CLOSED, ALL_JOURNALS_BALANCED, NO_UNRESOLVED_RECONCILIATION_VARIANCES
   * auto-recomputed, TRIAL_BALANCE_REVIEWED manual-only), rejecting with 409 and the incomplete
   * items otherwise - no bypass. A period with zero checklist rows at all (predates this feature)
   * skips the gate for backward compatibility.
   */
  async lockPeriod(tenantId: string, periodId: string) {
    const period = await this.prisma.accountingPeriod.findFirst({ where: { id: periodId, tenantId } });
    if (!period) throw notFound('Accounting period');
    if (period.status === 'LOCKED') return period;

    await this.closeChecklist.assertReadyToLock(tenantId, periodId);

    return this.prisma.accountingPeriod.update({
      where: { id: periodId },
      data: { status: 'LOCKED', lockedAt: new Date() },
    });
  }
}
