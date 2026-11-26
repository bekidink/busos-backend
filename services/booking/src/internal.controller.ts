import { Controller, Get, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { BookingService } from './booking.service.js';

@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly bookingService: BookingService) {}

  @Internal('sales')
  @Get('bookings')
  listConfirmedBookingsFor(
    @Query('tenantId') tenantId: string,
    @Query('brokerId') brokerId?: string,
    @Query('agentId') agentId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.bookingService.listConfirmedBookingsFor(tenantId, { brokerId, agentId, from, to });
  }
}
