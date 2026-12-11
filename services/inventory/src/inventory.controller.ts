import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, Roles } from '@busos/common';

import { InventoryService } from './inventory.service.js';

@ApiBearerAuth()
@ApiTags('inventory')
@Controller()
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @AllowGuest()
  @Get('trips/:tripId/availability')
  getAvailability(
    @CurrentTenantId() tenantId: string,
    @Param('tripId') tripId: string,
    @Query('fromStopId') fromStopId: string,
    @Query('toStopId') toStopId: string,
  ) {
    return this.inventoryService.getAvailability(tenantId, tripId, fromStopId, toStopId);
  }

  /** Admin-only read view - not @Internal, but still never exposes write access beyond releaseStuckHold below. */
  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get('trips/:tripId/inventory')
  getTripInventory(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string) {
    return this.inventoryService.getTripInventory(tenantId, tripId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('trips/:tripId/inventory/:seatId/release')
  releaseStuckHold(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string, @Param('seatId') seatId: string) {
    return this.inventoryService.releaseStuckHold(tenantId, tripId, seatId);
  }
}
