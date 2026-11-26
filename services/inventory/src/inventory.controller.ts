import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId } from '@busos/common';

import { InventoryService } from './inventory.service.js';

@ApiBearerAuth()
@ApiTags('inventory')
@Controller()
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('trips/:tripId/availability')
  getAvailability(
    @CurrentTenantId() tenantId: string,
    @Param('tripId') tripId: string,
    @Query('fromStopId') fromStopId: string,
    @Query('toStopId') toStopId: string,
  ) {
    return this.inventoryService.getAvailability(tenantId, tripId, fromStopId, toStopId);
  }
}
