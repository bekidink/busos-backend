import { Body, Controller, Get, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Internal, Roles } from '@busos/common';

import { NetworkService } from './network.service.js';
import { CreateRouteDto, CreateStopDto } from './network.dto.js';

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

  @Get('stops')
  listStops(@CurrentTenantId() tenantId: string) {
    return this.networkService.listStops(tenantId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('routes')
  createRoute(@CurrentTenantId() tenantId: string, @Body() dto: CreateRouteDto) {
    return this.networkService.createRoute(tenantId, dto);
  }

  @Get('routes')
  listRoutes(@CurrentTenantId() tenantId: string) {
    return this.networkService.listRoutes(tenantId);
  }

  @Get('routes/:routeId')
  getRoute(@CurrentTenantId() tenantId: string, @Param('routeId') routeId: string) {
    return this.networkService.getRoute(tenantId, routeId);
  }

  @Internal('scheduling')
  @Get('internal/routes/:routeId')
  async getRouteForScheduling(@Param('routeId') routeId: string, @Query('tenantId') tenantId: string) {
    const route = await this.networkService.getRouteForScheduling(tenantId, routeId);
    if (!route) throw new NotFoundException('Route not found.');
    return route;
  }
}
