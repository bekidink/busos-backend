import { Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, Internal, Roles } from '@busos/common';

import { NetworkService } from './network.service.js';
import {
  CancelDistrictDto,
  CreateBaySlotAssignmentDto,
  CreateDistrictDto,
  CreateRouteDto,
  CreateStopDto,
  CreateTerminalBayDto,
  ListBayAssignmentsQueryDto,
  ListDistrictsQueryDto,
  UpdateBaySlotAssignmentDto,
  UpdateDistrictDto,
  UpdateMarketplaceListingDto,
  UpdateRouteDto,
  UpdateStopDto,
  UpdateTerminalBayDto,
} from './network.dto.js';

@ApiBearerAuth()
@ApiTags('network')
@Controller()
export class NetworkController {
  constructor(private readonly networkService: NetworkService) {}

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('stops')
  createStop(@CurrentTenantId() tenantId: string, @Body() dto: CreateStopDto) {
    return this.networkService.createStop(tenantId, dto);
  }

  @AllowGuest()
  @Get('stops')
  listStops(@CurrentTenantId() tenantId: string) {
    return this.networkService.listStops(tenantId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('stops/:stopId')
  updateStop(@CurrentTenantId() tenantId: string, @Param('stopId') stopId: string, @Body() dto: UpdateStopDto) {
    return this.networkService.updateStop(tenantId, stopId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('stops/:stopId')
  deleteStop(@CurrentTenantId() tenantId: string, @Param('stopId') stopId: string) {
    return this.networkService.deleteStop(tenantId, stopId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('routes')
  createRoute(@CurrentTenantId() tenantId: string, @Body() dto: CreateRouteDto) {
    return this.networkService.createRoute(tenantId, dto);
  }

  @AllowGuest()
  @Get('routes')
  listRoutes(@CurrentTenantId() tenantId: string) {
    return this.networkService.listRoutes(tenantId);
  }

  @AllowGuest()
  @Get('routes/:routeId')
  getRoute(@CurrentTenantId() tenantId: string, @Param('routeId') routeId: string) {
    return this.networkService.getRoute(tenantId, routeId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('routes/:routeId')
  updateRoute(@CurrentTenantId() tenantId: string, @Param('routeId') routeId: string, @Body() dto: UpdateRouteDto) {
    return this.networkService.updateRoute(tenantId, routeId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('routes/:routeId')
  deleteRoute(@CurrentTenantId() tenantId: string, @Param('routeId') routeId: string) {
    return this.networkService.deleteRoute(tenantId, routeId);
  }

  /** Opt-in only: publishes/unpublishes this route's trips to the cross-tenant marketplace search. */
  @Roles('OWNER', 'ADMIN')
  @Patch('routes/:routeId/marketplace-listing')
  updateMarketplaceListing(
    @CurrentTenantId() tenantId: string,
    @Param('routeId') routeId: string,
    @Body() dto: UpdateMarketplaceListingDto,
  ) {
    return this.networkService.updateMarketplaceListing(tenantId, routeId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('districts')
  createDistrict(@CurrentTenantId() tenantId: string, @Body() dto: CreateDistrictDto) {
    return this.networkService.createDistrict(tenantId, dto);
  }

  @AllowGuest()
  @Get('districts')
  listDistricts(@CurrentTenantId() tenantId: string, @Query() query: ListDistrictsQueryDto) {
    return this.networkService.listDistricts(tenantId, query);
  }

  @AllowGuest()
  @Get('districts/:districtId')
  getDistrict(@CurrentTenantId() tenantId: string, @Param('districtId') districtId: string) {
    return this.networkService.getDistrict(tenantId, districtId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('districts/:districtId')
  updateDistrict(
    @CurrentTenantId() tenantId: string,
    @Param('districtId') districtId: string,
    @Body() dto: UpdateDistrictDto,
  ) {
    return this.networkService.updateDistrict(tenantId, districtId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('districts/:districtId')
  deleteDistrict(@CurrentTenantId() tenantId: string, @Param('districtId') districtId: string) {
    return this.networkService.deleteDistrict(tenantId, districtId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('districts/:districtId/cancel')
  cancelDistrict(
    @CurrentTenantId() tenantId: string,
    @Param('districtId') districtId: string,
    @Body() dto: CancelDistrictDto,
  ) {
    return this.networkService.cancelDistrict(tenantId, districtId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('districts/:districtId/reactivate')
  reactivateDistrict(@CurrentTenantId() tenantId: string, @Param('districtId') districtId: string) {
    return this.networkService.reactivateDistrict(tenantId, districtId);
  }

  // --- Terminal bays & slot assignments -------------------------------
  // Staff-only, tenant-scoped. Bays are children of the existing Stop
  // (terminal/station) model - see TerminalBay's schema comment.

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('terminal-bays')
  createTerminalBay(@CurrentTenantId() tenantId: string, @Body() dto: CreateTerminalBayDto) {
    return this.networkService.createTerminalBay(tenantId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get('terminal-bays')
  listTerminalBays(@CurrentTenantId() tenantId: string, @Query('stationId') stationId?: string) {
    return this.networkService.listTerminalBays(tenantId, stationId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get('terminal-bays/:bayId')
  getTerminalBay(@CurrentTenantId() tenantId: string, @Param('bayId') bayId: string) {
    return this.networkService.getTerminalBay(tenantId, bayId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('terminal-bays/:bayId')
  updateTerminalBay(
    @CurrentTenantId() tenantId: string,
    @Param('bayId') bayId: string,
    @Body() dto: UpdateTerminalBayDto,
  ) {
    return this.networkService.updateTerminalBay(tenantId, bayId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('terminal-bays/:bayId')
  deleteTerminalBay(@CurrentTenantId() tenantId: string, @Param('bayId') bayId: string) {
    return this.networkService.deleteTerminalBay(tenantId, bayId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('terminal-bays/:bayId/assignments')
  createBaySlotAssignment(
    @CurrentTenantId() tenantId: string,
    @Param('bayId') bayId: string,
    @Body() dto: CreateBaySlotAssignmentDto,
  ) {
    return this.networkService.createBaySlotAssignment(tenantId, bayId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get('terminal-bays/:bayId/assignments')
  listBaySlotAssignments(
    @CurrentTenantId() tenantId: string,
    @Param('bayId') bayId: string,
    @Query() query: ListBayAssignmentsQueryDto,
  ) {
    return this.networkService.listBaySlotAssignments(tenantId, bayId, query);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('terminal-bays/assignments/:assignmentId')
  updateBaySlotAssignment(
    @CurrentTenantId() tenantId: string,
    @Param('assignmentId') assignmentId: string,
    @Body() dto: UpdateBaySlotAssignmentDto,
  ) {
    return this.networkService.updateBaySlotAssignment(tenantId, assignmentId, dto);
  }

  @Internal('scheduling', 'pricing')
  @Get('internal/routes/:routeId')
  async getRouteForScheduling(@Param('routeId') routeId: string, @Query('tenantId') tenantId: string) {
    const route = await this.networkService.getRouteForScheduling(tenantId, routeId);
    if (!route) throw new NotFoundException('Route not found.');
    return route;
  }

  @Internal('search')
  @Get('internal/routes')
  findRoutesBetween(
    @Query('tenantId') tenantId: string,
    @Query('fromStopId') fromStopId: string,
    @Query('toStopId') toStopId: string,
  ) {
    return this.networkService.findRoutesBetween(tenantId, fromStopId, toStopId);
  }

  /**
   * Cross-tenant, unlike `findRoutesBetween` above (no `tenantId` query param - deliberately not
   * scoped to one caller tenant). Only `isMarketplaceListed=true` routes are ever returned. Used
   * by scheduling to assemble the cross-tenant marketplace trips feed for services/search.
   */
  @Internal('scheduling')
  @Get('internal/marketplace/routes')
  findMarketplaceRoutesBetween(@Query('fromStopId') fromStopId: string, @Query('toStopId') toStopId: string) {
    return this.networkService.findMarketplaceRoutesBetween(fromStopId, toStopId);
  }

  // --- data-ops bulk import/export -------------------------------------
  // Additive only: these new internal routes just call the same NetworkService methods the
  // existing public 'stops'/'routes' routes above already call (createStop, listStops,
  // listRoutes) - no existing endpoint or validation logic changes. They exist because the
  // public routes require a staff user token (AuthGuard's @Roles path), which a service-to-service
  // caller like data-ops never has - only a service token, which @Internal() routes accept.

  @Internal('data-ops')
  @Post('internal/stops')
  createStopForDataOps(@Query('tenantId') tenantId: string, @Body() dto: CreateStopDto) {
    return this.networkService.createStop(tenantId, dto);
  }

  @Internal('data-ops')
  @Get('internal/tenant-stops')
  listStopsForDataOps(@Query('tenantId') tenantId: string) {
    return this.networkService.listStops(tenantId);
  }

  @Internal('data-ops')
  @Get('internal/tenant-routes')
  listRoutesForDataOps(@Query('tenantId') tenantId: string) {
    return this.networkService.listRoutes(tenantId);
  }

  /**
   * Added for data-ops' new 'routes' bulk-import support (CSV rows -> a route + its ordered
   * stops in one call). Just calls the same NetworkService.createRoute the existing public
   * POST /routes above already calls - CreateRouteDto's existing validation (ArrayMinSize(2),
   * etc.) and createRoute's existing logic are completely unchanged.
   */
  @Internal('data-ops')
  @Post('internal/routes')
  createRouteForDataOps(@Query('tenantId') tenantId: string, @Body() dto: CreateRouteDto) {
    return this.networkService.createRoute(tenantId, dto);
  }
}
