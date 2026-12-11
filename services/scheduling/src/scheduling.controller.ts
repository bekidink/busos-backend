import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { SchedulingService } from './scheduling.service.js';
import {
  AssignCrewDto,
  CreateScheduleDto,
  CreateTripDto,
  DelayTripDto,
  GenerateTripsDto,
  RescheduleTripDto,
  UpdateReadinessItemDto,
  UpdateTripStatusDto,
} from './scheduling.dto.js';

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

  @AllowGuest()
  @Get('trips')
  listTrips(
    @CurrentTenantId() tenantId: string,
    @Query('routeId') routeId?: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('date') date?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('status') status?: string,
    @Query('tripType') tripType?: string,
  ) {
    return this.schedulingService.listTrips(tenantId, { routeId, vehicleId, date, from, to, status, tripType });
  }

  // Must be declared before 'trips/:tripId' below - otherwise that param route would swallow
  // this literal path as a tripId.
  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get('trips/upcoming-departures')
  listUpcomingDepartures(@CurrentTenantId() tenantId: string, @Query('withinMinutes') withinMinutes?: string) {
    return this.schedulingService.listUpcomingDepartures(tenantId, withinMinutes ? Number(withinMinutes) : 60);
  }

  @AllowGuest()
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
  @Post('trips/:tripId/delay')
  delayTrip(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string, @Body() dto: DelayTripDto) {
    return this.schedulingService.delayTrip(tenantId, tripId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('trips/:tripId/assign-crew')
  assignCrew(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string, @Body() dto: AssignCrewDto) {
    return this.schedulingService.assignCrew(tenantId, tripId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Get('trips/:tripId/readiness')
  getReadiness(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string) {
    return this.schedulingService.computeReadiness(tenantId, tripId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('trips/:tripId/dispatch-approval')
  approveDispatch(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('tripId') tripId: string) {
    return this.schedulingService.approveDispatch(tenantId, tripId, user.userId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('trips/:tripId/readiness/:item')
  updateReadinessItem(
    @CurrentTenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('tripId') tripId: string,
    @Param('item') item: string,
    @Body() dto: UpdateReadinessItemDto,
  ) {
    return this.schedulingService.updateReadinessItem(tenantId, tripId, item, user.userId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('trips/:tripId')
  rescheduleTrip(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string, @Body() dto: RescheduleTripDto) {
    return this.schedulingService.rescheduleTrip(tenantId, tripId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Delete('trips/:tripId')
  deleteTrip(@CurrentTenantId() tenantId: string, @Param('tripId') tripId: string) {
    return this.schedulingService.deleteTrip(tenantId, tripId);
  }
}
