import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { SupplierService } from './supplier.service.js';
import { CreateSupplierDto, UpdateSupplierDto } from './supplier.dto.js';

/** Supplier registry - the vendors an operator buys from. Broad staff can create/list
 * (purchasing is ordinary back-office work for dispatch/cashier/conductor staff too), but
 * updating a supplier's record (including suspending it) is OWNER/ADMIN only. */
@ApiBearerAuth()
@ApiTags('suppliers')
@Controller('suppliers')
export class SupplierController {
  constructor(private readonly suppliers: SupplierService) {}

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreateSupplierDto) {
    return this.suppliers.create(tenantId, dto);
  }

  @Get()
  list(@CurrentTenantId() tenantId: string, @Query('status') status?: 'ACTIVE' | 'SUSPENDED') {
    return this.suppliers.list(tenantId, { status });
  }

  @Get(':id')
  getOne(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.suppliers.getSupplier(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateSupplierDto) {
    return this.suppliers.update(tenantId, id, dto);
  }
}
