import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { BookingService } from './booking.service.js';
import { CancelBookingDto, ConfirmBookingDto, HoldSeatsDto } from './booking.dto.js';

@ApiBearerAuth()
@ApiTags('booking')
@Controller()
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Get('trips/:tripId/availability')
  getAvailability(
    @CurrentTenantId() tenantId: string,
    @Param('tripId') tripId: string,
    @Query('fromStopId') fromStopId: string,
    @Query('toStopId') toStopId: string,
  ) {
    return this.bookingService.getAvailability(tenantId, tripId, fromStopId, toStopId);
  }

  @Roles('OWNER', 'ADMIN', 'CASHIER', 'CONDUCTOR')
  @Post('trips/:tripId/seat-holds')
  holdSeats(
    @CurrentTenantId() tenantId: string,
    @Param('tripId') tripId: string,
    @Body() dto: HoldSeatsDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bookingService.holdSeats(tenantId, tripId, dto, user.userId, user.branchId);
  }

  @Roles('OWNER', 'ADMIN', 'CASHIER', 'CONDUCTOR')
  @Post('bookings/:bookingId/confirm')
  confirmBooking(
    @CurrentTenantId() tenantId: string,
    @Param('bookingId') bookingId: string,
    @Body() dto: ConfirmBookingDto,
  ) {
    return this.bookingService.confirmBooking(tenantId, bookingId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'CASHIER', 'DISPATCHER')
  @Post('bookings/:bookingId/cancel')
  cancelBooking(
    @CurrentTenantId() tenantId: string,
    @Param('bookingId') bookingId: string,
    @Body() dto: CancelBookingDto,
  ) {
    return this.bookingService.cancelBooking(tenantId, bookingId, dto.reason);
  }

  @Get('bookings/:bookingId')
  getBooking(@CurrentTenantId() tenantId: string, @Param('bookingId') bookingId: string) {
    return this.bookingService.getBooking(tenantId, bookingId);
  }

  @Get('bookings')
  listBookings(@CurrentTenantId() tenantId: string, @Query('tripId') tripId?: string, @Query('pnr') pnr?: string) {
    return this.bookingService.listBookings(tenantId, { tripId, pnr });
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CONDUCTOR')
  @Get('trips/:tripId/manifest')
  getManifest(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string) {
    return this.bookingService.getManifest(tenantId, tripId);
  }

  @Roles('OWNER', 'ADMIN', 'CONDUCTOR')
  @Post('trips/:tripId/manifest/:ticketId/board')
  boardTicket(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string, @Param('ticketId') ticketId: string) {
    return this.bookingService.boardTicket(tenantId, tripId, ticketId);
  }

  @Get('trips/:tripId/occupancy')
  getOccupancy(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string) {
    return this.bookingService.getOccupancy(tenantId, tripId);
  }
}
