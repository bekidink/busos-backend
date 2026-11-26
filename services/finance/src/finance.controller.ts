import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { FinanceService } from './finance.service.js';
import {
  CloseCashierSessionDto,
  CreatePayoutDto,
  CreateSettlementDto,
  CreateTenantInvoiceDto,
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
  @Post('billing/invoices')
  createTenantInvoice(@CurrentTenantId() tenantId: string, @Body() dto: CreateTenantInvoiceDto) {
    return this.financeService.createTenantInvoice(tenantId, dto);
  }

  @Get('billing/invoices')
  listTenantInvoices(@CurrentTenantId() tenantId: string) {
    return this.financeService.listTenantInvoices(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('billing/invoices/:invoiceId/mark-paid')
  markInvoicePaid(@CurrentTenantId() tenantId: string, @Param('invoiceId') invoiceId: string) {
    return this.financeService.markInvoicePaid(tenantId, invoiceId);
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
}
