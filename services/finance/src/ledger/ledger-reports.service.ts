import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { PrismaService } from '../prisma.service.js';

/**
 * Reporting/export layer on top of the ledger: per-account statements and a flat CSV export of
 * journal+journal-line rows for tax/accounting purposes. Read-only - never posts or mutates a
 * Journal/JournalLine.
 */
@Injectable()
export class LedgerReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * GET /finance/ledger/accounts/:accountId/statement - every JournalLine touching this account
   * with an effective date in [dateFrom, dateTo], in effectiveDate order, plus a running balance
   * seeded from the opening balance (the account's net debit-minus-credit balance strictly
   * before dateFrom) and the resulting closing balance. Debit increases the running balance,
   * credit decreases it, uniformly across account types (same convention as
   * JournalPostingService.getTrialBalance's balanceCents) - callers who need a sign convention
   * per account type (e.g. a LIABILITY account's "normal" balance being a credit) should flip the
   * sign themselves based on the account's `type` in the response.
   */
  async getAccountStatement(tenantId: string, accountId: string, range: { dateFrom: string; dateTo: string }) {
    const account = await this.prisma.chartOfAccount.findFirst({ where: { id: accountId, tenantId } });
    if (!account) throw notFound('Account');

    const dateFrom = new Date(range.dateFrom);
    const dateTo = new Date(range.dateTo);
    if (dateTo < dateFrom) throw badRequest('invalid_range', 'dateTo must be on or after dateFrom.');

    const openingLines = await this.prisma.journalLine.findMany({
      where: { accountId, journal: { tenantId, effectiveDate: { lt: dateFrom } } },
      select: { debitCents: true, creditCents: true },
    });
    const openingBalanceCents = openingLines.reduce((sum, l) => sum + (l.debitCents - l.creditCents), 0);

    const lines = await this.prisma.journalLine.findMany({
      where: { accountId, journal: { tenantId, effectiveDate: { gte: dateFrom, lte: dateTo } } },
      include: { journal: true },
      orderBy: [{ journal: { effectiveDate: 'asc' } }, { id: 'asc' }],
    });

    let runningBalanceCents = openingBalanceCents;
    const statementLines = lines.map((l) => {
      runningBalanceCents += l.debitCents - l.creditCents;
      return {
        journalLineId: l.id,
        journalId: l.journalId,
        effectiveDate: l.journal.effectiveDate.toISOString(),
        sourceType: l.journal.sourceType,
        sourceReference: l.journal.sourceReference,
        debitCents: l.debitCents,
        creditCents: l.creditCents,
        description: l.description,
        runningBalanceCents,
      };
    });

    return {
      accountId: account.id,
      accountCode: account.code,
      accountName: account.name,
      accountType: account.type,
      dateFrom: dateFrom.toISOString(),
      dateTo: dateTo.toISOString(),
      openingBalanceCents,
      closingBalanceCents: runningBalanceCents,
      lineCount: statementLines.length,
      lines: statementLines,
    };
  }

  /**
   * GET /finance/ledger/export/csv - one row per JournalLine matching the filters, hand-rolled
   * CSV (no dependency: the escaping rule is just "if the field contains a comma, double quote,
   * or newline, wrap it in double quotes and double up any double quotes inside it"). Returns the
   * raw CSV text; the controller sets the Content-Type/Content-Disposition headers.
   */
  async exportJournalsCsv(tenantId: string, filters: { sourceType?: string; dateFrom?: string; dateTo?: string }): Promise<string> {
    const journals = await this.prisma.journal.findMany({
      where: {
        tenantId,
        sourceType: filters.sourceType,
        effectiveDate: {
          gte: filters.dateFrom ? new Date(filters.dateFrom) : undefined,
          lte: filters.dateTo ? new Date(filters.dateTo) : undefined,
        },
      },
      include: { lines: { include: { account: true } } },
      orderBy: { effectiveDate: 'asc' },
    });

    const header = [
      'JournalId',
      'EffectiveDate',
      'SourceType',
      'SourceReference',
      'AccountCode',
      'AccountName',
      'DebitCents',
      'CreditCents',
      'Currency',
      'Description',
    ];
    const rows: string[] = [header.join(',')];

    for (const journal of journals) {
      for (const line of journal.lines) {
        rows.push(
          [
            journal.id,
            journal.effectiveDate.toISOString(),
            journal.sourceType,
            journal.sourceReference,
            line.account.code,
            line.account.name,
            String(line.debitCents),
            String(line.creditCents),
            line.currency,
            line.description ?? '',
          ]
            .map(csvEscape)
            .join(','),
        );
      }
    }

    return rows.join('\r\n') + '\r\n';
  }
}

/** Escapes a single CSV field per RFC 4180: quote the field (doubling any embedded quotes)
 * whenever it contains a comma, double quote, or line break - otherwise leave it bare. */
function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
