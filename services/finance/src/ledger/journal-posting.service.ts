import { Injectable, Logger } from '@nestjs/common';
import { badRequest, conflict, notFound } from '@busos/common';

import { PrismaService } from '../prisma.service.js';
import { ChartOfAccountsService } from './chart-of-accounts.service.js';

export interface PostJournalLineInput {
  accountCode: string;
  debitCents?: number;
  creditCents?: number;
  currency?: string;
  description?: string;
}

export interface PostJournalInput {
  effectiveDate: Date;
  sourceType: string;
  sourceReference: string;
  lines: PostJournalLineInput[];
  createdByUserId?: string;
}

interface InsertJournalInput {
  effectiveDate: Date;
  sourceType: string;
  sourceReference: string;
  reversalOfJournalId?: string;
  createdByUserId?: string;
  lines: { accountId: string; debitCents: number; creditCents: number; currency: string; description?: string }[];
}

/**
 * Posts double-entry journals. Every public entry point here:
 *  - validates the balanced-entry invariant (sum(debit) === sum(credit)) in
 *    application code, inside the same transaction as the insert;
 *  - checks the target accounting period isn't LOCKED;
 *  - is idempotent on (tenantId, sourceType, sourceReference): if a journal
 *    already exists for that key, it's returned as-is rather than duplicated.
 */
@Injectable()
export class JournalPostingService {
  private readonly logger = new Logger(JournalPostingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly chartOfAccounts: ChartOfAccountsService,
  ) {}

  /** Looks up accounts by code, validates, and inserts Journal+JournalLines in one transaction. */
  async postJournal(tenantId: string, input: PostJournalInput) {
    const existing = await this.prisma.journal.findUnique({
      where: {
        tenantId_sourceType_sourceReference: {
          tenantId,
          sourceType: input.sourceType,
          sourceReference: input.sourceReference,
        },
      },
      include: { lines: true },
    });
    if (existing) return existing;

    const accounts = await this.chartOfAccounts.getOrSeed(tenantId);
    const accountByCode = new Map(accounts.map((a) => [a.code, a]));

    const lines = input.lines.map((l) => {
      const account = accountByCode.get(l.accountCode);
      if (!account) {
        throw badRequest('unknown_account_code', `No chart-of-accounts entry for code "${l.accountCode}".`);
      }
      return {
        accountId: account.id,
        debitCents: l.debitCents ?? 0,
        creditCents: l.creditCents ?? 0,
        currency: l.currency ?? 'ETB',
        description: l.description,
      };
    });

    return this.insertJournal(tenantId, {
      effectiveDate: input.effectiveDate,
      sourceType: input.sourceType,
      sourceReference: input.sourceReference,
      createdByUserId: input.createdByUserId,
      lines,
    });
  }

  /**
   * Reverses a posted journal: creates a new Journal with every line's
   * debit/credit flipped, linked back via reversalOfJournalId. The original
   * is never modified or deleted (journals are immutable).
   *
   * Idempotent: the reversal is itself posted via insertJournal with
   * sourceType 'reversal' and sourceReference set to the original journal's
   * id, so reversing the same journal twice returns the same reversal
   * instead of creating a second one.
   *
   * The reversal is a brand-new journal, so it is itself subject to the
   * period-lock check against its own effectiveDate (default: now) - it does
   * NOT inherit an exemption from the original journal's date. Pass an
   * explicit effectiveDate to post the reversal into a specific (open)
   * period, e.g. when correcting an entry from a period that has since
   * closed.
   */
  async reverseJournal(tenantId: string, journalId: string, createdByUserId?: string, effectiveDate?: Date) {
    const original = await this.prisma.journal.findFirst({
      where: { id: journalId, tenantId },
      include: { lines: true },
    });
    if (!original) throw notFound('Journal');

    this.logger.log(`Reversing journal ${original.id} (source ${original.sourceType}:${original.sourceReference})`);

    const lines = original.lines.map((l) => ({
      accountId: l.accountId,
      debitCents: l.creditCents,
      creditCents: l.debitCents,
      currency: l.currency,
      description: l.description ? `Reversal: ${l.description}` : 'Reversal',
    }));

    return this.insertJournal(tenantId, {
      effectiveDate: effectiveDate ?? new Date(),
      sourceType: 'reversal',
      sourceReference: original.id,
      reversalOfJournalId: original.id,
      createdByUserId,
      lines,
    });
  }

  private async insertJournal(tenantId: string, input: InsertJournalInput) {
    // Re-check idempotency (covers the reversal path, which doesn't go through postJournal's
    // own up-front check) before doing any validation work.
    const existing = await this.prisma.journal.findUnique({
      where: {
        tenantId_sourceType_sourceReference: {
          tenantId,
          sourceType: input.sourceType,
          sourceReference: input.sourceReference,
        },
      },
      include: { lines: true },
    });
    if (existing) return existing;

    const totalDebit = input.lines.reduce((sum, l) => sum + l.debitCents, 0);
    const totalCredit = input.lines.reduce((sum, l) => sum + l.creditCents, 0);
    if (input.lines.length === 0 || totalDebit !== totalCredit) {
      throw badRequest(
        'unbalanced_journal',
        `Journal does not balance: total debits (${totalDebit}) must equal total credits (${totalCredit}).`,
      );
    }

    const period = await this.prisma.accountingPeriod.findFirst({
      where: { tenantId, startDate: { lte: input.effectiveDate }, endDate: { gte: input.effectiveDate } },
    });
    if (period?.status === 'LOCKED') {
      throw conflict('period_locked', 'This accounting period is locked; no new journals may be posted into it.');
    }

    return this.prisma.$transaction(async (tx) => {
      // Re-check inside the transaction to close the race between the check above and this
      // insert (two concurrent callers racing the same idempotency key).
      const raceCheck = await tx.journal.findUnique({
        where: {
          tenantId_sourceType_sourceReference: {
            tenantId,
            sourceType: input.sourceType,
            sourceReference: input.sourceReference,
          },
        },
        include: { lines: true },
      });
      if (raceCheck) return raceCheck;

      return tx.journal.create({
        data: {
          tenantId,
          effectiveDate: input.effectiveDate,
          periodId: period?.id ?? null,
          sourceType: input.sourceType,
          sourceReference: input.sourceReference,
          reversalOfJournalId: input.reversalOfJournalId,
          createdByUserId: input.createdByUserId,
          lines: { create: input.lines },
        },
        include: { lines: true },
      });
    });
  }

  listJournals(tenantId: string, filters: { sourceType?: string; dateFrom?: string; dateTo?: string }) {
    return this.prisma.journal.findMany({
      where: {
        tenantId,
        sourceType: filters.sourceType,
        effectiveDate: {
          gte: filters.dateFrom ? new Date(filters.dateFrom) : undefined,
          lte: filters.dateTo ? new Date(filters.dateTo) : undefined,
        },
      },
      orderBy: { effectiveDate: 'desc' },
    });
  }

  async getJournal(tenantId: string, journalId: string) {
    const journal = await this.prisma.journal.findFirst({
      where: { id: journalId, tenantId },
      include: { lines: { include: { account: true } } },
    });
    if (!journal) throw notFound('Journal');
    return journal;
  }

  /** Basic trial balance: sum of debits/credits per account, for journals effective on or before `asOf`. */
  async getTrialBalance(tenantId: string, asOf: Date) {
    const accounts = await this.chartOfAccounts.getOrSeed(tenantId);
    const lines = await this.prisma.journalLine.findMany({
      where: { journal: { tenantId, effectiveDate: { lte: asOf } } },
      select: { accountId: true, debitCents: true, creditCents: true },
    });

    const totalsByAccount = new Map<string, { debitCents: number; creditCents: number }>();
    for (const line of lines) {
      const t = totalsByAccount.get(line.accountId) ?? { debitCents: 0, creditCents: 0 };
      t.debitCents += line.debitCents;
      t.creditCents += line.creditCents;
      totalsByAccount.set(line.accountId, t);
    }

    const rows = accounts.map((a) => {
      const t = totalsByAccount.get(a.id) ?? { debitCents: 0, creditCents: 0 };
      return {
        accountId: a.id,
        code: a.code,
        name: a.name,
        type: a.type,
        debitCents: t.debitCents,
        creditCents: t.creditCents,
        balanceCents: t.debitCents - t.creditCents,
      };
    });

    const totalDebitCents = rows.reduce((sum, r) => sum + r.debitCents, 0);
    const totalCreditCents = rows.reduce((sum, r) => sum + r.creditCents, 0);

    return { asOf: asOf.toISOString(), accounts: rows, totalDebitCents, totalCreditCents };
  }
}
