import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { VoucherService } from './voucher.service.js';
import { CreateVoucherDto, RedeemVoucherDto, UpdateVoucherDto } from './voucher.dto.js';

@ApiBearerAuth()
@ApiTags('loyalty')
@Controller('loyalty/vouchers')
export class VoucherController {
  constructor(private readonly voucherService: VoucherService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreateVoucherDto) {
    return this.voucherService.create(tenantId, dto);
  }

  @Get()
  list(@CurrentTenantId() tenantId: string, @Query('status') status?: 'ACTIVE' | 'DISABLED' | 'EXPIRED') {
    return this.voucherService.list(tenantId, { status });
  }

  // `redeem` (bare) is declared ahead of `:voucherId` below so Nest/Express matches this
  // literal segment first - otherwise `:voucherId` would swallow it (same ordering fix as
  // ParcelController's `claims` route ahead of `:parcelId`).
  @Post('redeem')
  redeem(@CurrentTenantId() tenantId: string, @Body() dto: RedeemVoucherDto) {
    return this.voucherService.redeem(tenantId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':voucherId')
  update(@CurrentTenantId() tenantId: string, @Param('voucherId') voucherId: string, @Body() dto: UpdateVoucherDto) {
    return this.voucherService.update(tenantId, voucherId, dto);
  }
}
