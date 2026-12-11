import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { SchedulingService } from './scheduling.service.js';

@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly schedulingService: SchedulingService) {}

  @Internal('booking', 'parcel')
  @Get('trips/:tripId')
  getTripSummary(@Param('tripId') tripId: string, @Query('tenantId') tenantId: string) {
    return this.schedulingService.getTripSummary(tenantId, tripId);
  }

  @Internal('search')
  @Get('routes/:routeId/trips')
  listTripsForRoute(@Param('routeId') routeId: string, @Query('tenantId') tenantId: string, @Query('date') date?: string) {
    return this.schedulingService.listTrips(tenantId, { routeId, date });
  }

  /**
   * Cross-tenant (no `tenantId` query param, deliberately unlike `listTripsForRoute` above) -
   * trips for marketplace-listed routes between two stops, across every tenant that opted in.
   * Feeds services/search's GET /search/marketplace-trips.
   */
  @Internal('search')
  @Get('marketplace/trips')
  listMarketplaceTrips(@Query('fromStopId') fromStopId: string, @Query('toStopId') toStopId: string, @Query('date') date?: string) {
    return this.schedulingService.listMarketplaceTrips(fromStopId, toStopId, date);
  }

  @Internal('inventory', 'booking')
  @Get('trips/:tripId/seat-snapshot')
  getSeatSnapshot(@Param('tripId') tripId: string, @Query('tenantId') tenantId: string) {
    return this.schedulingService.getSeatSnapshot(tenantId, tripId);
  }

  /**
   * New, minimal endpoint for analytics-service's occupancy-by-route report: a thin delegation
   * to the existing `SchedulingService.listTrips` (same method the Roles-gated public
   * `GET /trips` listing already uses), just exposed tenant-wide across a date range for a
   * service caller. No new business logic - the existing `listTripsForRoute` entry above can't
   * answer "every route in this window" without already knowing every routeId up front.
   */
  @Internal('analytics')
  @Get('reporting/trips')
  listTripsForReporting(
    @Query('tenantId') tenantId: string,
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('routeId') routeId?: string,
  ) {
    return this.schedulingService.listTrips(tenantId, { from, to, routeId });
  }
}
