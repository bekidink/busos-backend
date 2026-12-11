import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId } from '@busos/common';

import { SearchService } from './search.service.js';

@ApiBearerAuth()
@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @AllowGuest()
  @Get('trips')
  searchTrips(
    @CurrentTenantId() tenantId: string,
    @Query('fromStopId') fromStopId: string,
    @Query('toStopId') toStopId: string,
    @Query('date') date?: string,
  ) {
    return this.searchService.searchTrips(tenantId, fromStopId, toStopId, date);
  }

  /**
   * Deliberate exception to tenant scoping - the only one in this codebase. Every other
   * @AllowGuest() route still reads @CurrentTenantId() off the verified JWT (even a guest token
   * carries a single tenantId); this one doesn't, because a marketplace search is cross-tenant
   * by definition. Safe to leave unscoped because the underlying query (search.service ->
   * scheduling -> network) only ever returns routes an operator explicitly opted in to publish
   * via PATCH /routes/:id/marketplace-listing - there is no way to see a non-listed tenant's
   * inventory through this endpoint. The pre-existing GET /trips above is untouched.
   */
  @AllowGuest()
  @Get('marketplace-trips')
  searchMarketplaceTrips(
    @Query('fromStopId') fromStopId: string,
    @Query('toStopId') toStopId: string,
    @Query('date') date?: string,
  ) {
    return this.searchService.searchMarketplaceTrips(fromStopId, toStopId, date);
  }
}
