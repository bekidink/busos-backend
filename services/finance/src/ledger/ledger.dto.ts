import { IsDateString, IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateAccountingPeriodDto {
  @IsDateString()
  startDate!: string;

  @IsDateString()
  endDate!: string;
}

export class ListJournalsDto {
  @IsOptional()
  @IsString()
  sourceType?: string;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;
}

export class TrialBalanceQueryDto {
  @IsOptional()
  @IsDateString()
  asOf?: string;
}

export class ReverseJournalDto {
  /** Defaults to now. Pass this to post the reversal into a specific (open) period. */
  @IsOptional()
  @IsDateString()
  effectiveDate?: string;
}

/** GET /finance/ledger/accounts/:accountId/statement - date range is required: the opening
 * balance is defined as the account's running balance strictly before `dateFrom`, so an
 * unbounded statement has no well-defined opening balance. */
export class AccountStatementQueryDto {
  @IsDateString()
  dateFrom!: string;

  @IsDateString()
  dateTo!: string;
}

/** GET /finance/ledger/export/csv - same filters as listJournals, dateFrom/dateTo optional
 * (an unfiltered export is a legitimate "export everything" request). */
export class ExportJournalsCsvQueryDto {
  @IsOptional()
  @IsString()
  sourceType?: string;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;
}

export const PERIOD_CLOSE_CHECKLIST_ITEMS = [
  'ALL_CASHIER_SESSIONS_CLOSED',
  'ALL_JOURNALS_BALANCED',
  'NO_UNRESOLVED_RECONCILIATION_VARIANCES',
  'TRIAL_BALANCE_REVIEWED',
] as const;
export type PeriodCloseChecklistItemValue = (typeof PERIOD_CLOSE_CHECKLIST_ITEMS)[number];

const PERIOD_CLOSE_CHECKLIST_STATUSES = ['PENDING', 'PASSED', 'FAILED', 'ACKNOWLEDGED'] as const;

/** PATCH /finance/ledger/accounting-periods/:id/close-checklist/:item - an ordinary
 * data-correction action; always requires a note explaining the basis for the determination,
 * same as the scheduling dispatch-readiness checklist's PATCH /readiness/:item. Setting a row to
 * ACKNOWLEDGED is the override that sticks through later automatic recomputes (the finance
 * equivalent of that other checklist's NOT_APPLICABLE). */
export class UpdateCloseChecklistItemDto {
  @IsIn(PERIOD_CLOSE_CHECKLIST_STATUSES)
  status!: (typeof PERIOD_CLOSE_CHECKLIST_STATUSES)[number];

  @IsString()
  @MinLength(2)
  note!: string;
}
