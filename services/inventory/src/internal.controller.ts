import { Body, Controller, Param, Post, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { InventoryService } from './inventory.service.js';
import { ConfirmSeatBookingsDto, HoldSeatsDto, ReleaseSeatBookingsDto } from './inventory.dto.js';

/** Only Booking calls these — the hot path never leaves this service's own database transaction. */
@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Internal('booking')
  @Post('trips/:tripId/seat-holds')
  holdSeats(@Param('tripId') tripId: string, @Query('tenantId') tenantId: string, @Body() dto: HoldSeatsDto) {
    return this.inventoryService.holdSeats(tenantId, tripId, dto);
  }

  @Internal('booking')
  @Post('seat-bookings/confirm')
  confirmSeatBookings(@Body() dto: ConfirmSeatBookingsDto) {
    return this.inventoryService.confirmSeatBookings(dto.bookingId);
  }

  @Internal('booking')
  @Post('seat-bookings/release')
  releaseSeatBookings(@Body() dto: ReleaseSeatBookingsDto) {
    return this.inventoryService.releaseSeatBookings(dto.bookingId);
  }
}
