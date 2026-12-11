import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { FinanceService } from './finance.service.js';
import {
  CloseCashierSessionDto,
  CreatePayoutDto,
  CreateSettlementDto,
  FinanceReconciliationQueryDto,
  ListFinanceBookingsDto,
  ListFinanceRefundsDto,
  MarkPayoutPaidDto,
  OpenCashierSessionDto,
} from './finance.dto.js';

@ApiBearerAuth()
@ApiTags('finance')
@Controller()
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  @Roles('OWNER', 'ADMIN', 'CASHIER')
  @Post('cashier-sessions/open')
  openSession(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: OpenCashierSessionDto) {
    return this.financeService.openSession(tenantId, user.userId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'CASHIER')
  @Patch('cashier-sessions/:sessionId/close')
  closeSession(@CurrentTenantId() tenantId: string, @Param('sessionId') sessionId: string, @Body() dto: CloseCashierSessionDto) {
    return this.financeService.closeSession(tenantId, sessionId, dto);
  }

  @Get('cashier-sessions')
  listSessions(@CurrentTenantId() tenantId: string, @Query('branchId') branchId?: string, @Query('status') status?: 'OPEN' | 'CLOSED') {
    return this.financeService.listSessions(tenantId, { branchId, status });
  }

  @Roles('OWNER', 'ADMIN')
  @Post('settlements')
  createSettlement(@CurrentTenantId() tenantId: string, @Body() dto: CreateSettlementDto) {
    return this.financeService.createSettlement(tenantId, dto);
  }

  @Get('settlements')
  listSettlements(@CurrentTenantId() tenantId: string, @Query('vehicleId') vehicleId?: string, @Query('status') status?: 'DRAFT' | 'FINAL') {
    return this.financeService.listSettlements(tenantId, { vehicleId, status });
  }

  @Roles('OWNER', 'ADMIN')
  @Post('payouts')
  createPayout(@CurrentTenantId() tenantId: string, @Body() dto: CreatePayoutDto) {
    return this.financeService.createPayout(tenantId, dto);
  }

  @Get('payouts')
  listPayouts(@CurrentTenantId() tenantId: string, @Query('vehicleId') vehicleId?: string, @Query('status') status?: 'PENDING' | 'PAID') {
    return this.financeService.listPayouts(tenantId, { vehicleId, status });
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('payouts/:payoutId/mark-paid')
  markPayoutPaid(@CurrentTenantId() tenantId: string, @Param('payoutId') payoutId: string, @Body() dto: MarkPayoutPaidDto) {
    return this.financeService.markPayoutPaid(tenantId, payoutId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('reports/revenue')
  getRevenueReport(
    @CurrentTenantId() tenantId: string,
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.financeService.getRevenueReport(tenantId, { branchId, from, to });
  }

  /** Filterable booking listing for finance (branch/route/date-range/passenger-name search).
   * Bookings themselves live in booking-service's DB; this delegates to it (see PeersService). */
  @Roles('OWNER', 'ADMIN', 'CASHIER')
  @Get('finance/bookings')
  listFinanceBookings(@CurrentTenantId() tenantId: string, @Query() query: ListFinanceBookingsDto) {
    return this.financeService.listBookingsReport(tenantId, query);
  }

  /** Cross-references expected revenue (confirmed bookings, net of refunds) against what
   * payment-service actually captured for the period, flagging a discrepancy. */
  @Roles('OWNER', 'ADMIN')
  @Get('finance/reconciliation')
  getReconciliation(@CurrentTenantId() tenantId: string, @Query() query: FinanceReconciliationQueryDto) {
    return this.financeService.getReconciliationReport(tenantId, query);
  }

  /** Cross-booking refund management view: who issued it, why, and who bears the cost
   * (CUSTOMER/PLATFORM/TENANT), aggregated for reporting. Refund records themselves live in
   * booking-service's DB; this delegates to it (see PeersService). */
  @Roles('OWNER', 'ADMIN')
  @Get('finance/refunds')
  listFinanceRefunds(@CurrentTenantId() tenantId: string, @Query() query: ListFinanceRefundsDto) {
    return this.financeService.listFinanceRefunds(tenantId, query);
  }
}
