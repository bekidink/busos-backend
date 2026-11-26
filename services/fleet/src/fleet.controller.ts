import { Body, Controller, Get, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CallingService, CurrentTenantId, Internal, Roles, type ServiceCaller } from '@busos/common';

import { FleetService } from './fleet.service.js';
import { CreateCrewMemberDto, CreateDocumentDto, CreateSeatMapDto, CreateVehicleDto } from './fleet.dto.js';

@ApiBearerAuth()
@ApiTags('fleet')
@Controller()
export class FleetController {
  constructor(private readonly fleetService: FleetService) {}

  @Roles('OWNER', 'ADMIN')
  @Post('seat-maps')
  createSeatMap(@CurrentTenantId() tenantId: string, @Body() dto: CreateSeatMapDto) {
    return this.fleetService.createSeatMap(tenantId, dto);
  }

  @Get('seat-maps')
  listSeatMaps(@CurrentTenantId() tenantId: string) {
    return this.fleetService.listSeatMaps(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('vehicles')
  createVehicle(@CurrentTenantId() tenantId: string, @Body() dto: CreateVehicleDto) {
    return this.fleetService.createVehicle(tenantId, dto);
  }

  @Get('vehicles')
  listVehicles(@CurrentTenantId() tenantId: string) {
    return this.fleetService.listVehicles(tenantId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('crew')
  createCrewMember(@CurrentTenantId() tenantId: string, @Body() dto: CreateCrewMemberDto) {
    return this.fleetService.createCrewMember(tenantId, dto);
  }

  @Get('crew')
  listCrewMembers(@CurrentTenantId() tenantId: string) {
    return this.fleetService.listCrewMembers(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('vehicles/documents')
  createDocument(@CurrentTenantId() tenantId: string, @Body() dto: CreateDocumentDto) {
    return this.fleetService.createDocument(tenantId, dto);
  }

  @Get('vehicles/documents/expiring')
  listExpiringDocuments(@CurrentTenantId() tenantId: string, @Query('withinDays') withinDays?: string) {
    return this.fleetService.listExpiringDocuments(tenantId, withinDays ? Number(withinDays) : undefined);
  }

  @Internal('scheduling')
  @Get('internal/vehicles/:vehicleId')
  async getVehicleForScheduling(
    @Param('vehicleId') vehicleId: string,
    @Query('tenantId') tenantId: string,
    @CallingService() _caller: ServiceCaller,
  ) {
    const vehicle = await this.fleetService.getVehicleForScheduling(tenantId, vehicleId);
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    return vehicle;
  }

  @Internal('scheduling')
  @Get('internal/crew/:crewMemberId')
  async getCrewMemberForScheduling(@Param('crewMemberId') crewMemberId: string, @Query('tenantId') tenantId: string) {
    const crew = await this.fleetService.getCrewMemberForScheduling(tenantId, crewMemberId);
    if (!crew) throw new NotFoundException('Crew member not found.');
    return crew;
  }
}
