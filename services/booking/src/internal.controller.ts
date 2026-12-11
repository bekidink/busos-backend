import { Controller, Get, Param, Query } from '@nestjs/common';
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

  /** Backs finance's `GET /finance/bookings` filterable listing (FinanceService.listBookingsReport). */
  @Internal('finance')
  @Get('reporting/bookings')
  listBookingsForFinance(
    @Query('tenantId') tenantId: string,
    @Query('branchId') branchId?: string,
    @Query('routeId') routeId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('name') name?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.bookingService.listBookingsForFinance(tenantId, {
      branchId,
      routeId,
      dateFrom,
      dateTo,
      name,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  /** Backs finance's `GET /finance/refunds` cross-booking refund-management view and its
   * reconciliation report (FinanceService.listFinanceRefunds / getReconciliationReport). */
  @Internal('finance')
  @Get('reporting/refunds')
  listRefundsForFinance(
    @Query('tenantId') tenantId: string,
    @Query('status') status?: 'COMPLETED' | 'PENDING_MANUAL',
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.bookingService.listRefundsForTenant(tenantId, { status, branchId, from, to });
  }

  /** Backs analytics-service's occupancy-by-route report: a thin delegation to the existing
   * `BookingService.getOccupancy` (the same method its own Roles-gated `GET
   * /trips/:tripId/occupancy` uses) - no seat-counting logic is duplicated here, this only
   * exposes the already-computed total-vs-confirmed-seats result to a service caller. */
  @Internal('analytics')
  @Get('reporting/occupancy/:tripId')
  getOccupancyForReporting(@Param('tripId') tripId: string, @Query('tenantId') tenantId: string) {
    return this.bookingService.getOccupancy(tenantId, tripId);
  }

  /** Backs analytics-service's route-profitability and underperforming-trips reports: a thin
   * delegation to the existing `BookingService.getTripStatsForReporting` - confirmed-booking
   * revenue and cancellation counts for a single trip, no business logic duplicated here. */
  @Internal('analytics')
  @Get('reporting/trip-stats/:tripId')
  getTripStatsForReporting(@Param('tripId') tripId: string, @Query('tenantId') tenantId: string) {
    return this.bookingService.getTripStatsForReporting(tenantId, tripId);
  }
}
