import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { PaymentIntentService } from './payment-intent.service.js';
import { CreatePaymentIntentDto, RecordPaymentAttemptDto } from './payment-intent.dto.js';

/**
 * New, parallel endpoints alongside the legacy internal-only Payment flow (see
 * internal.controller.ts / payment.service.ts, both untouched). Tenant-scoped like every other
 * staff-facing controller in this monorepo - never internal/service-to-service.
 */
@ApiBearerAuth()
@ApiTags('payment')
@Controller('payment-intents')
export class PaymentIntentController {
  constructor(private readonly paymentIntentService: PaymentIntentService) {}

  @Roles('OWNER', 'ADMIN', 'CASHIER')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreatePaymentIntentDto) {
    return this.paymentIntentService.createIntent(tenantId, dto);
  }

  @Get(':id')
  get(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.paymentIntentService.getIntent(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN', 'CASHIER')
  @Post(':id/attempts')
  recordAttempt(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: RecordPaymentAttemptDto) {
    return this.paymentIntentService.recordAttempt(tenantId, id, dto);
  }
}
