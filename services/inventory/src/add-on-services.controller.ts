import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, Roles } from '@busos/common';

import { AddOnServicesService } from './add-on-services.service.js';
import type { AddOnCategory } from './add-on-services.dto.js';
import { CreateAddOnSelectionDto, CreateAddOnServiceDto, UpdateAddOnServiceDto } from './add-on-services.dto.js';

@ApiBearerAuth()
@ApiTags('add-on-services')
@Controller()
export class AddOnServicesController {
  constructor(private readonly addOnServicesService: AddOnServicesService) {}

  @Roles('OWNER', 'ADMIN')
  @Post('add-on-services')
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreateAddOnServiceDto) {
    return this.addOnServicesService.createAddOnService(tenantId, dto);
  }

  /** Any authenticated tenant member can browse the catalog - mutation is OWNER/ADMIN only. */
  @Get('add-on-services')
  list(
    @CurrentTenantId() tenantId: string,
    @Query('category') category?: AddOnCategory,
    @Query('active') active?: string,
  ) {
    return this.addOnServicesService.listAddOnServices(tenantId, category, active);
  }

  @Get('add-on-services/:addOnServiceId')
  get(@CurrentTenantId() tenantId: string, @Param('addOnServiceId') addOnServiceId: string) {
    return this.addOnServicesService.getAddOnService(tenantId, addOnServiceId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('add-on-services/:addOnServiceId')
  update(
    @CurrentTenantId() tenantId: string,
    @Param('addOnServiceId') addOnServiceId: string,
    @Body() dto: UpdateAddOnServiceDto,
  ) {
    return this.addOnServicesService.updateAddOnService(tenantId, addOnServiceId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('add-on-services/:addOnServiceId')
  remove(@CurrentTenantId() tenantId: string, @Param('addOnServiceId') addOnServiceId: string) {
    return this.addOnServicesService.deleteAddOnService(tenantId, addOnServiceId);
  }

  /**
   * Manual/direct-creation endpoint for this pass: Booking doesn't yet call this
   * automatically at checkout time. Staff-facing, same roles Booking itself uses
   * for counter-side booking actions (seat holds, check-in).
   */
  @Roles('OWNER', 'ADMIN', 'CASHIER', 'CONDUCTOR')
  @Post('add-on-services/:addOnServiceId/selections')
  createSelection(
    @CurrentTenantId() tenantId: string,
    @Param('addOnServiceId') addOnServiceId: string,
    @Body() dto: CreateAddOnSelectionDto,
  ) {
    return this.addOnServicesService.createSelection(tenantId, addOnServiceId, dto);
  }

  /** Guest-allowed, like Booking's own GET /bookings/:bookingId - a passenger can view their own booking's add-ons. */
  @AllowGuest()
  @Get('bookings/:bookingId/add-on-selections')
  listSelectionsForBooking(@CurrentTenantId() tenantId: string, @Param('bookingId') bookingId: string) {
    return this.addOnServicesService.listSelectionsForBooking(tenantId, bookingId);
  }
}
