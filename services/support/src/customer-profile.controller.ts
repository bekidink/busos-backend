import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { CustomerProfileService } from './customer-profile.service.js';
import { UpdateCustomerProfileDto, UpsertCustomerProfileDto } from './customer-profile.dto.js';

/**
 * Customer CRM: one profile per customer (by phone and/or email) per tenant,
 * tracking contact preferences and marketing consent. Entirely staff-facing:
 * unlike guest ticket/no-show/lost-property reporting, there's no per-customer
 * token that could prove "this caller is this phone/email" (a guest token is
 * only tenant-scoped, it carries no contact-identity claim), so every route
 * here - including the consent/preferences PATCH the task calls out as
 * possibly customer-reachable - is staff-only (@Roles) rather than opened to
 * @AllowGuest(). If a customer-identity-bearing guest token is introduced
 * later, PATCH :id is the one to revisit.
 */
@ApiBearerAuth()
@ApiTags('customer-profiles')
@Controller('customer-profiles')
export class CustomerProfileController {
  constructor(private readonly customerProfileService: CustomerProfileService) {}

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Post()
  upsert(@CurrentTenantId() tenantId: string, @Body() dto: UpsertCustomerProfileDto) {
    return this.customerProfileService.upsert(tenantId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Get()
  list(@CurrentTenantId() tenantId: string, @Query('phone') phone?: string, @Query('email') email?: string) {
    return this.customerProfileService.list(tenantId, { phone, email });
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Get(':id')
  get(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.customerProfileService.get(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Patch(':id')
  update(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateCustomerProfileDto) {
    return this.customerProfileService.update(tenantId, id, dto);
  }
}
