import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma.service.js';
import type { AccountType } from '../generated/prisma/client.js';

/**
 * Minimal default chart of accounts, seeded once per tenant on first use.
 * This is intentionally a small, sensible starting set - NOT an exhaustive
 * chart - covering just enough accounts for the ledger integration this
 * release ships (cashier-session close) plus the handful of buckets the PRD
 * calls out by name (receivables, revenue, a refunds liability, a
 * commission expense, and a suspense account for unmatched/unidentified
 * money). Operators can add more accounts over time (sub-accounts via
 * parentAccountId); this seed is just the floor.
 */
const DEFAULT_CHART: { code: string; name: string; type: AccountType }[] = [
  { code: '1000', name: 'Cash', type: 'ASSET' },
  { code: '1100', name: 'Accounts Receivable', type: 'ASSET' },
  { code: '4000', name: 'Ticket Revenue', type: 'REVENUE' },
  { code: '2100', name: 'Refunds Payable', type: 'LIABILITY' },
  { code: '5000', name: 'Commission Expense', type: 'EXPENSE' },
  // Suspense: holds unmatched provider deposits, unidentified cash, unknown
  // refunds and reconciliation variances until they can be traced to a real
  // account. Modeled as ASSET (a debit balance here - an unexplained inflow
  // held in suspense - is the common case); a credit balance is equally
  // valid (unexplained outflow/shortfall) since nothing in Postgres or the
  // app enforces a sign per account type, only the per-journal balance
  // invariant.
  { code: '9000', name: 'Suspense', type: 'ASSET' },
];

@Injectable()
export class ChartOfAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns the tenant's chart, seeding the default set first if the tenant has none yet. */
  async getOrSeed(tenantId: string) {
    const existing = await this.prisma.chartOfAccount.findMany({ where: { tenantId }, orderBy: { code: 'asc' } });
    if (existing.length > 0) return existing;

    await this.prisma.chartOfAccount.createMany({
      data: DEFAULT_CHART.map((a) => ({ tenantId, code: a.code, name: a.name, type: a.type })),
      skipDuplicates: true,
    });
    return this.prisma.chartOfAccount.findMany({ where: { tenantId }, orderBy: { code: 'asc' } });
  }
}
