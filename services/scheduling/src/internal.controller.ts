import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { SchedulingService } from './scheduling.service.js';

@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly schedulingService: SchedulingService) {}

  @Internal('booking')
  @Get('trips/:tripId')
  getTripSummary(@Param('tripId') tripId: string, @Query('tenantId') tenantId: string) {
    return this.schedulingService.getTripSummary(tenantId, tripId);
  }

  @Internal('inventory', 'booking')
  @Get('trips/:tripId/seat-snapshot')
  getSeatSnapshot(@Param('tripId') tripId: string, @Query('tenantId') tenantId: string) {
    return this.schedulingService.getSeatSnapshot(tenantId, tripId);
  }
}
