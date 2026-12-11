import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import {
  CashierVarianceQueryDto,
  OccupancyByRouteQueryDto,
  RevenueTrendQueryDto,
  RouteProfitabilityQueryDto,
  UnderperformingTripsQueryDto,
} from './reports.dto.js';
import { ReportsService } from './reports.service.js';

/** v1 aggregate reports - read-only, staff-only (reporting is an owner/admin concern, same
 * gating convention as finance's own `/reports/revenue`). */
@ApiBearerAuth()
@ApiTags('analytics')
@Controller('analytics/reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Roles('OWNER', 'ADMIN')
  @Get('occupancy-by-route')
  occupancyByRoute(@CurrentTenantId() tenantId: string, @Query() query: OccupancyByRouteQueryDto) {
    return this.reportsService.occupancyByRoute(tenantId, query);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('revenue-trend')
  revenueTrend(@CurrentTenantId() tenantId: string, @Query() query: RevenueTrendQueryDto) {
    return this.reportsService.revenueTrend(tenantId, query);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('cashier-variance')
  cashierVariance(@CurrentTenantId() tenantId: string, @Query() query: CashierVarianceQueryDto) {
    return this.reportsService.cashierVariance(tenantId, query);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('route-profitability')
  routeProfitability(@CurrentTenantId() tenantId: string, @Query() query: RouteProfitabilityQueryDto) {
    return this.reportsService.routeProfitability(tenantId, query);
  }

  /** Informational only - flags candidate trips for a human scheduler to review; never alters a
   * schedule, cancels a trip, or takes any action itself. */
  @Roles('OWNER', 'ADMIN')
  @Get('underperforming-trips')
  underperformingTrips(@CurrentTenantId() tenantId: string, @Query() query: UnderperformingTripsQueryDto) {
    return this.reportsService.underperformingTrips(tenantId, query);
  }
}
