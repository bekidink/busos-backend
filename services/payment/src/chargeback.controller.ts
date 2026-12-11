import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { PaymentIntentService } from './payment-intent.service.js';
import { CreateChargebackDto, UpdateChargebackDto } from './payment-intent.dto.js';

/** Chargebacks can reference either a new PaymentIntent or a legacy Payment (see CreateChargebackDto). */
@ApiBearerAuth()
@ApiTags('payment')
@Controller('chargebacks')
export class ChargebackController {
  constructor(private readonly paymentIntentService: PaymentIntentService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreateChargebackDto) {
    return this.paymentIntentService.createChargeback(tenantId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'CASHIER')
  @Get()
  list(@CurrentTenantId() tenantId: string, @Query('status') status?: string) {
    return this.paymentIntentService.listChargebacks(tenantId, { status });
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateChargebackDto) {
    return this.paymentIntentService.updateChargeback(tenantId, id, dto);
  }
}
