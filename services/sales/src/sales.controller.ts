import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { SalesService } from './sales.service.js';
import {
  CreateAgentDto,
  CreateApprovedTravellerDto,
  CreateBrokerCommissionDto,
  CreateBrokerDto,
  CreateCorporateAccountDto,
  CreateCorporateChargeDto,
  GenerateCorporateInvoiceDto,
  ListBrokerCommissionsQueryDto,
  UpdateBrokerDto,
  UpdateCorporateAccountDto,
  UpdateCorporateInvoiceDto,
} from './sales.dto.js';
import type { CorporateAccountStatus } from './generated/prisma/enums.js';

@ApiBearerAuth()
@ApiTags('sales')
@Controller()
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Roles('OWNER', 'ADMIN')
  @Post('brokers')
  createBroker(@CurrentTenantId() tenantId: string, @Body() dto: CreateBrokerDto) {
    return this.salesService.createBroker(tenantId, dto);
  }

  @Get('brokers')
  listBrokers(@CurrentTenantId() tenantId: string, @Query('active') active?: string, @Query('branchId') branchId?: string) {
    return this.salesService.listBrokers(tenantId, { active: active === undefined ? undefined : active === 'true', branchId });
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('brokers/:brokerId')
  updateBroker(@CurrentTenantId() tenantId: string, @Param('brokerId') brokerId: string, @Body() dto: UpdateBrokerDto) {
    return this.salesService.updateBroker(tenantId, brokerId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('brokers/:brokerId/deactivate')
  deactivateBroker(@CurrentTenantId() tenantId: string, @Param('brokerId') brokerId: string) {
    return this.salesService.setBrokerActive(tenantId, brokerId, false);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('brokers/:brokerId/reactivate')
  reactivateBroker(@CurrentTenantId() tenantId: string, @Param('brokerId') brokerId: string) {
    return this.salesService.setBrokerActive(tenantId, brokerId, true);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('brokers/:brokerId/ledger')
  getBrokerLedger(
    @CurrentTenantId() tenantId: string,
    @Param('brokerId') brokerId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.salesService.getBrokerLedger(tenantId, brokerId, { from, to });
  }

  // Manually record (or internally hook in) a commission accrual for a
  // broker-attributed sale. Booking/finance don't yet call this automatically;
  // see sales.service.ts recordBrokerCommission for intended callers.
  @Roles('OWNER', 'ADMIN')
  @Post('brokers/:brokerId/commissions')
  recordBrokerCommission(
    @CurrentTenantId() tenantId: string,
    @Param('brokerId') brokerId: string,
    @Body() dto: CreateBrokerCommissionDto,
  ) {
    return this.salesService.recordBrokerCommission(tenantId, brokerId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('brokers/:brokerId/commissions')
  listBrokerCommissions(
    @CurrentTenantId() tenantId: string,
    @Param('brokerId') brokerId: string,
    @Query() query: ListBrokerCommissionsQueryDto,
  ) {
    return this.salesService.listBrokerCommissions(tenantId, brokerId, query);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('brokers/:brokerId/commissions/summary')
  getBrokerCommissionSummary(@CurrentTenantId() tenantId: string, @Param('brokerId') brokerId: string) {
    return this.salesService.getBrokerCommissionSummary(tenantId, brokerId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('brokers/:brokerId/commissions/:entryId/mark-paid')
  markBrokerCommissionPaid(
    @CurrentTenantId() tenantId: string,
    @Param('brokerId') brokerId: string,
    @Param('entryId') entryId: string,
  ) {
    return this.salesService.markBrokerCommissionPaid(tenantId, brokerId, entryId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('agents')
  createAgent(@CurrentTenantId() tenantId: string, @Body() dto: CreateAgentDto) {
    return this.salesService.createAgent(tenantId, dto);
  }

  @Get('agents')
  listAgents(@CurrentTenantId() tenantId: string, @Query('active') active?: string, @Query('branchId') branchId?: string) {
    return this.salesService.listAgents(tenantId, { active: active === undefined ? undefined : active === 'true', branchId });
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('agents/:agentId/deactivate')
  deactivateAgent(@CurrentTenantId() tenantId: string, @Param('agentId') agentId: string) {
    return this.salesService.setAgentActive(tenantId, agentId, false);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('agents/:agentId/reactivate')
  reactivateAgent(@CurrentTenantId() tenantId: string, @Param('agentId') agentId: string) {
    return this.salesService.setAgentActive(tenantId, agentId, true);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('agents/:agentId/ledger')
  getAgentLedger(
    @CurrentTenantId() tenantId: string,
    @Param('agentId') agentId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.salesService.getAgentLedger(tenantId, agentId, { from, to });
  }

  // --- Corporate accounts (B2B on-account billing) -------------------------

  @Roles('OWNER', 'ADMIN')
  @Post('corporate-accounts')
  createCorporateAccount(@CurrentTenantId() tenantId: string, @Body() dto: CreateCorporateAccountDto) {
    return this.salesService.createCorporateAccount(tenantId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('corporate-accounts')
  listCorporateAccounts(@CurrentTenantId() tenantId: string, @Query('status') status?: CorporateAccountStatus) {
    return this.salesService.listCorporateAccounts(tenantId, { status });
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('corporate-accounts/:id')
  updateCorporateAccount(
    @CurrentTenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCorporateAccountDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.salesService.updateCorporateAccount(tenantId, id, dto, user.isGuest ? null : user.userId);
  }

  /** For a corporate account's credit-limit increase parked PENDING_APPROVAL (four-eyes gate,
   * see SalesService.updateCorporateAccount): explicitly re-checks the approvals service and,
   * once a different staff member has decided it, lets it proceed (APPROVED) or clears it
   * (REJECTED). No event bus wiring for this - a staff screen (or this same caller) calls it
   * again later to re-check. */
  @Roles('OWNER', 'ADMIN')
  @Post('corporate-accounts/:id/sync-credit-limit-approval-status')
  syncCreditLimitApprovalStatus(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.salesService.syncCreditLimitApprovalStatus(tenantId, id);
  }

  // Invoice-specific routes use a literal 'invoices' first path segment, so
  // register them before the ':id/invoices' routes below (same "specific
  // sub-route before general parameterized route" convention used at the
  // gateway's route table).
  @Roles('OWNER', 'ADMIN')
  @Patch('corporate-accounts/invoices/:invoiceId')
  updateCorporateInvoice(
    @CurrentTenantId() tenantId: string,
    @Param('invoiceId') invoiceId: string,
    @Body() dto: UpdateCorporateInvoiceDto,
  ) {
    return this.salesService.updateCorporateInvoice(tenantId, invoiceId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('corporate-accounts/invoices/:invoiceId')
  getCorporateInvoice(@CurrentTenantId() tenantId: string, @Param('invoiceId') invoiceId: string) {
    return this.salesService.getCorporateInvoiceOrThrow(tenantId, invoiceId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('corporate-accounts/:id/travellers')
  addApprovedTraveller(
    @CurrentTenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: CreateApprovedTravellerDto,
  ) {
    return this.salesService.addApprovedTraveller(tenantId, id, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('corporate-accounts/:id/travellers')
  listApprovedTravellers(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.salesService.listApprovedTravellers(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('corporate-accounts/:id/charges')
  recordCorporateCharge(
    @CurrentTenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: CreateCorporateChargeDto,
  ) {
    return this.salesService.recordCorporateCharge(tenantId, id, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('corporate-accounts/:id/invoices/generate')
  generateCorporateInvoice(
    @CurrentTenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: GenerateCorporateInvoiceDto,
  ) {
    return this.salesService.generateCorporateInvoice(tenantId, id, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('corporate-accounts/:id/invoices')
  listCorporateInvoices(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.salesService.listCorporateInvoices(tenantId, id);
  }
}
