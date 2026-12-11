import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { PlatformBillingService } from './platform-billing.service.js';
import { CreateTenantInvoiceDto } from './platform-billing.dto.js';
import { PlansService } from './plans.service.js';
import { CommissionService } from './commission.service.js';
import { UsageService } from './usage.service.js';

@ApiBearerAuth()
@ApiTags('platform-billing')
@Controller('billing')
export class PlatformBillingController {
  constructor(
    private readonly billingService: PlatformBillingService,
    private readonly plans: PlansService,
    private readonly commission: CommissionService,
    private readonly usage: UsageService,
  ) {}

  @Roles('OWNER', 'ADMIN')
  @Post('invoices')
  createTenantInvoice(@CurrentTenantId() tenantId: string, @Body() dto: CreateTenantInvoiceDto) {
    return this.billingService.createTenantInvoice(tenantId, dto);
  }

  @Get('invoices')
  listTenantInvoices(@CurrentTenantId() tenantId: string) {
    return this.billingService.listTenantInvoices(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('invoices/:invoiceId/mark-paid')
  markInvoicePaid(@CurrentTenantId() tenantId: string, @Param('invoiceId') invoiceId: string) {
    return this.billingService.markInvoicePaid(tenantId, invoiceId);
  }

  /** The tenant's own current subscription plan, assigned by a platform admin via /platform. */
  @Get('subscription')
  getOwnSubscription(@CurrentTenantId() tenantId: string) {
    return this.plans.getTenantSubscription(tenantId);
  }

  /** The tenant's own effective commission rate (its override if set, else the platform default). */
  @Get('commission-config')
  getOwnCommissionConfig(@CurrentTenantId() tenantId: string) {
    return this.commission.getEffectiveConfig(tenantId);
  }

  /** The tenant's own current-period usage across all metered metrics, with limits and over-quota/grace-period state. */
  @Roles('OWNER', 'ADMIN')
  @Get('usage')
  getOwnUsage(@CurrentTenantId() tenantId: string) {
    return this.usage.getUsage(tenantId);
  }
}
