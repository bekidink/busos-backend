import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { BookingService } from './booking.service.js';
import {
  CancelBookingDto,
  CheckInDto,
  ConfirmBookingDto,
  HoldSeatsDto,
  ListReviewsQueryDto,
  ManualRefundDto,
  ModerateReviewDto,
  ReviewSummaryQueryDto,
  SetCancellationPolicyDto,
  SubmitReviewDto,
} from './booking.dto.js';

@ApiBearerAuth()
@ApiTags('booking')
@Controller()
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @AllowGuest()
  @Roles('OWNER', 'ADMIN', 'CASHIER', 'CONDUCTOR')
  @Post('trips/:tripId/seat-holds')
  holdSeats(
    @CurrentTenantId() tenantId: string,
    @Param('tripId') tripId: string,
    @Body() dto: HoldSeatsDto,
    @CurrentUser() user: AuthUser,
  ) {
    // A guest token's subject is "guest:<uuid>", not a real users-table id, and
    // created_by_user_id is a uuid column - null it out rather than writing that raw string.
    return this.bookingService.holdSeats(tenantId, tripId, dto, user.isGuest ? null : user.userId, user.branchId);
  }

  @AllowGuest()
  @Roles('OWNER', 'ADMIN', 'CASHIER', 'CONDUCTOR')
  @Post('bookings/:bookingId/confirm')
  confirmBooking(
    @CurrentTenantId() tenantId: string,
    @Param('bookingId') bookingId: string,
    @Body() dto: ConfirmBookingDto,
  ) {
    return this.bookingService.confirmBooking(tenantId, bookingId, dto);
  }

  @AllowGuest()
  @Roles('OWNER', 'ADMIN', 'CASHIER', 'DISPATCHER')
  @Post('bookings/:bookingId/cancel')
  cancelBooking(
    @CurrentTenantId() tenantId: string,
    @Param('bookingId') bookingId: string,
    @Body() dto: CancelBookingDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bookingService.cancelBooking(tenantId, bookingId, dto, user.isGuest ? null : user.userId);
  }

  @AllowGuest()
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
  boardTicket(@CurrentTenantId() tenantId: string, @Param('ticketId') ticketId: string) {
    return this.bookingService.boardTicket(tenantId, ticketId);
  }

  /** Confirm-before-boarding: resolves a scanned/typed code without changing ticket state. */
  @Roles('OWNER', 'ADMIN', 'CONDUCTOR')
  @Get('trips/:tripId/check-in/lookup')
  lookupCheckIn(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string, @Query('code') code: string) {
    return this.bookingService.lookupCheckIn(tenantId, tripId, code);
  }

  /** One-shot: resolve a scanned/typed code and board it immediately. */
  @Roles('OWNER', 'ADMIN', 'CONDUCTOR')
  @Post('trips/:tripId/check-in')
  checkIn(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string, @Body() dto: CheckInDto) {
    return this.bookingService.checkIn(tenantId, tripId, dto.code);
  }

  @Get('trips/:tripId/occupancy')
  getOccupancy(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string) {
    return this.bookingService.getOccupancy(tenantId, tripId);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('cancellation-policy')
  getCancellationPolicy(@CurrentTenantId() tenantId: string) {
    return this.bookingService.getCancellationPolicy(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Put('cancellation-policy')
  setCancellationPolicy(@CurrentTenantId() tenantId: string, @Body() dto: SetCancellationPolicyDto) {
    return this.bookingService.setCancellationPolicy(tenantId, dto);
  }

  /** A goodwill/manual refund that does NOT cancel the booking (it stays CONFIRMED) - distinct
   * from cancelBooking's automatic policy-driven refund above. */
  @Roles('OWNER', 'ADMIN', 'CASHIER')
  @Post('bookings/:bookingId/refund')
  manualRefund(
    @CurrentTenantId() tenantId: string,
    @Param('bookingId') bookingId: string,
    @Body() dto: ManualRefundDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bookingService.manualRefund(tenantId, bookingId, dto, user.isGuest ? null : user.userId);
  }

  @Roles('OWNER', 'ADMIN', 'CASHIER')
  @Get('bookings/:bookingId/refunds')
  listRefunds(@CurrentTenantId() tenantId: string, @Param('bookingId') bookingId: string) {
    return this.bookingService.listRefunds(tenantId, bookingId);
  }

  /** For a refund manualRefund parked PENDING_APPROVAL (four-eyes gate, see BookingService):
   * explicitly re-checks the approvals service and, once a different staff member has decided
   * it, lets it proceed (APPROVED) or marks it terminal (REJECTED). No event bus wiring for
   * this task - a staff screen (or this same caller) calls it again later to re-check. */
  @Roles('OWNER', 'ADMIN', 'CASHIER')
  @Post('bookings/:bookingId/refunds/:refundId/sync-approval-status')
  syncRefundApprovalStatus(
    @CurrentTenantId() tenantId: string,
    @Param('bookingId') bookingId: string,
    @Param('refundId') refundId: string,
  ) {
    return this.bookingService.syncRefundApprovalStatus(tenantId, bookingId, refundId);
  }

  /** Passenger self-service: submit a rating/review for a completed trip. Same `@AllowGuest()`
   * ownership model as cancelBooking/getBooking above - see BookingService.submitReview. */
  @AllowGuest()
  @Post('bookings/:bookingId/review')
  submitReview(
    @CurrentTenantId() tenantId: string,
    @Param('bookingId') bookingId: string,
    @Body() dto: SubmitReviewDto,
  ) {
    return this.bookingService.submitReview(tenantId, bookingId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('reviews')
  listReviews(@CurrentTenantId() tenantId: string, @Query() query: ListReviewsQueryDto) {
    return this.bookingService.listReviews(tenantId, query);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('reviews/summary')
  getReviewSummary(@CurrentTenantId() tenantId: string, @Query() query: ReviewSummaryQueryDto) {
    return this.bookingService.getReviewSummary(tenantId, query.tripId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('reviews/:id/moderate')
  moderateReview(
    @CurrentTenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: ModerateReviewDto,
  ) {
    return this.bookingService.moderateReview(tenantId, id, dto);
  }
}
