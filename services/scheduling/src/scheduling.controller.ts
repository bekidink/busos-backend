import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { SchedulingService } from './scheduling.service.js';
import { AssignCrewDto, CreateScheduleDto, CreateTripDto, GenerateTripsDto, UpdateTripStatusDto } from './scheduling.dto.js';

@ApiBearerAuth()
@ApiTags('scheduling')
@Controller()
export class SchedulingController {
  constructor(private readonly schedulingService: SchedulingService) {}

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('schedules')
  createSchedule(@CurrentTenantId() tenantId: string, @Body() dto: CreateScheduleDto) {
    return this.schedulingService.createSchedule(tenantId, dto);
  }

  @Get('schedules')
  listSchedules(@CurrentTenantId() tenantId: string) {
    return this.schedulingService.listSchedules(tenantId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('schedules/:scheduleId/generate-trips')
  generateTrips(
    @CurrentTenantId() tenantId: string,
    @Param('scheduleId') scheduleId: string,
    @Body() dto: GenerateTripsDto,
  ) {
    return this.schedulingService.generateTrips(tenantId, scheduleId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('trips')
  createTrip(@CurrentTenantId() tenantId: string, @Body() dto: CreateTripDto) {
    return this.schedulingService.createTrip(tenantId, dto);
  }

  @Get('trips')
  listTrips(@CurrentTenantId() tenantId: string, @Query('routeId') routeId?: string, @Query('date') date?: string) {
    return this.schedulingService.listTrips(tenantId, { routeId, date });
  }

  @Get('trips/:tripId')
  getTrip(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string) {
    return this.schedulingService.getTrip(tenantId, tripId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('trips/:tripId/status')
  updateStatus(
    @CurrentTenantId() tenantId: string,
    @Param('tripId') tripId: string,
    @Body() dto: UpdateTripStatusDto,
  ) {
    return this.schedulingService.updateStatus(tenantId, tripId, dto.status);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('trips/:tripId/assign-crew')
  assignCrew(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string, @Body() dto: AssignCrewDto) {
    return this.schedulingService.assignCrew(tenantId, tripId, dto);
  }
}
