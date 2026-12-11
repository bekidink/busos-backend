import { Controller, Get, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { FinanceService } from './finance.service.js';

/**
 * New controller: finance had no internal/service-to-service surface before this - every
 * existing endpoint was Roles-gated for a tenant user (see finance.controller.ts). Both routes
 * below are thin delegations to already-existing FinanceService methods (the same ones backing
 * `GET /reports/revenue` and `GET /cashier-sessions`), added only so analytics-service can
 * compose revenue-trend and cashier-variance reports without duplicating finance's own
 * revenue-summing / variance math.
 */
@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly financeService: FinanceService) {}

  @Internal('analytics')
  @Get('reporting/revenue')
  getRevenueForReporting(
    @Query('tenantId') tenantId: string,
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.financeService.getRevenueReport(tenantId, { branchId, from, to });
  }

  @Internal('analytics')
  @Get('reporting/cashier-sessions')
  listCashierSessionsForReporting(
    @Query('tenantId') tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.financeService.listSessions(tenantId, { branchId, from, to });
  }
}
