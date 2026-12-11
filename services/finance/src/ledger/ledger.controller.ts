import { Body, Controller, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';
import type { Response } from 'express';

import { AccountingPeriodsService } from './accounting-periods.service.js';
import { ChartOfAccountsService } from './chart-of-accounts.service.js';
import { JournalPostingService } from './journal-posting.service.js';
import { LedgerReportsService } from './ledger-reports.service.js';
import { PeriodCloseChecklistService } from './period-close-checklist.service.js';
import {
  AccountStatementQueryDto,
  CreateAccountingPeriodDto,
  ExportJournalsCsvQueryDto,
  ListJournalsDto,
  ReverseJournalDto,
  TrialBalanceQueryDto,
  UpdateCloseChecklistItemDto,
} from './ledger.dto.js';

/**
 * Ledger read/admin endpoints. All routes are nested under the existing
 * '/api/v1/finance' gateway prefix (see packages/contracts/src/modules.ts) -
 * no new top-level route was added, so no contracts rebuild is required for
 * these to be reachable through the gateway.
 *
 * Posting itself (JournalPostingService.postJournal) has no direct HTTP
 * endpoint in this release; it's exercised via the cashier-session-close
 * integration in FinanceService. Manual/ad-hoc posting is left as future work.
 */
@ApiBearerAuth()
@ApiTags('finance-ledger')
@Controller('finance/ledger')
export class LedgerController {
  constructor(
    private readonly chartOfAccounts: ChartOfAccountsService,
    private readonly journalPosting: JournalPostingService,
    private readonly accountingPeriods: AccountingPeriodsService,
    private readonly ledgerReports: LedgerReportsService,
    private readonly closeChecklist: PeriodCloseChecklistService,
  ) {}

  @Get('chart-of-accounts')
  getChartOfAccounts(@CurrentTenantId() tenantId: string) {
    return this.chartOfAccounts.getOrSeed(tenantId);
  }

  @Get('journals')
  listJournals(@CurrentTenantId() tenantId: string, @Query() query: ListJournalsDto) {
    return this.journalPosting.listJournals(tenantId, query);
  }

  @Get('journals/:id')
  getJournal(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.journalPosting.getJournal(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('journals/:id/reverse')
  reverseJournal(
    @CurrentTenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReverseJournalDto,
  ) {
    return this.journalPosting.reverseJournal(tenantId, id, user.userId, dto.effectiveDate ? new Date(dto.effectiveDate) : undefined);
  }

  @Get('trial-balance')
  getTrialBalance(@CurrentTenantId() tenantId: string, @Query() query: TrialBalanceQueryDto) {
    return this.journalPosting.getTrialBalance(tenantId, query.asOf ? new Date(query.asOf) : new Date());
  }

  @Get('accounts/:accountId/statement')
  getAccountStatement(
    @CurrentTenantId() tenantId: string,
    @Param('accountId') accountId: string,
    @Query() query: AccountStatementQueryDto,
  ) {
    return this.ledgerReports.getAccountStatement(tenantId, accountId, query);
  }

  /** CSV export for tax/accounting purposes. Uses @Res() directly (same pattern as
   * file-storage's InternalController.download) so the handler controls Content-Type and
   * Content-Disposition precisely rather than going through Nest's default JSON response. */
  @Get('export/csv')
  async exportJournalsCsv(@CurrentTenantId() tenantId: string, @Query() query: ExportJournalsCsvQueryDto, @Res() res: Response) {
    const csv = await this.ledgerReports.exportJournalsCsv(tenantId, query);
    const suffix = [query.dateFrom, query.dateTo].filter(Boolean).join('_to_') || 'all';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ledger-export-${suffix}.csv"`);
    res.send(csv);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('accounting-periods')
  createPeriod(@CurrentTenantId() tenantId: string, @Body() dto: CreateAccountingPeriodDto) {
    return this.accountingPeriods.createPeriod(tenantId, dto);
  }

  @Get('accounting-periods')
  listPeriods(@CurrentTenantId() tenantId: string) {
    return this.accountingPeriods.listPeriods(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('accounting-periods/:id/lock')
  lockPeriod(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.accountingPeriods.lockPeriod(tenantId, id);
  }

  @Get('accounting-periods/:id/close-readiness')
  getCloseReadiness(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.closeChecklist.computeCloseReadiness(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('accounting-periods/:id/close-checklist/:item')
  updateCloseChecklistItem(
    @CurrentTenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('item') item: string,
    @Body() dto: UpdateCloseChecklistItemDto,
  ) {
    return this.closeChecklist.updateChecklistItem(tenantId, id, item, user.userId, dto);
  }
}
