import { Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { badRequest, CallingService, CurrentTenantId, CurrentUser, Internal, Roles, type AuthUser, type ServiceCaller } from '@busos/common';

import { FleetService } from './fleet.service.js';
import {
  AssignVehicleRouteDto,
  CreateCrewAllowanceDto,
  CreateCrewAvailabilityDto,
  CreateCrewDutyAssignmentDto,
  CreateCrewMemberDto,
  CreateCrewProfileDto,
  CreateCrewQualificationDto,
  CreateDocumentDto,
  CreateFuelTransactionDto,
  CreateSeatMapDto,
  CreateVehicleDefectDto,
  CreateVehicleDto,
  CreateWorkOrderDto,
  CreateWorkOrderLaborDto,
  UpdateCrewAllowanceDto,
  UpdateCrewAvailabilityDto,
  UpdateCrewAvailabilityStatusDto,
  UpdateCrewDutyAssignmentDto,
  UpdateCrewMemberDto,
  UpdateCrewProfileDto,
  UpdateCrewQualificationDto,
  UpdateCrewStatusDto,
  UpdateDocumentDto,
  UpdateSeatMapDto,
  UpdateVehicleDefectStatusDto,
  UpdateVehicleDto,
  UpdateWorkOrderDto,
} from './fleet.dto.js';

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
  @Patch('seat-maps/:seatMapId')
  updateSeatMap(@CurrentTenantId() tenantId: string, @Param('seatMapId') seatMapId: string, @Body() dto: UpdateSeatMapDto) {
    return this.fleetService.updateSeatMap(tenantId, seatMapId, dto);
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

  @Roles('OWNER', 'ADMIN')
  @Patch('vehicles/:vehicleId')
  updateVehicle(@CurrentTenantId() tenantId: string, @Param('vehicleId') vehicleId: string, @Body() dto: UpdateVehicleDto) {
    return this.fleetService.updateVehicle(tenantId, vehicleId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('vehicles/:vehicleId')
  deleteVehicle(@CurrentTenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.fleetService.deleteVehicle(tenantId, vehicleId);
  }

  @Get('vehicles/:vehicleId/routes')
  listVehicleRoutes(@CurrentTenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.fleetService.listVehicleRoutes(tenantId, vehicleId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('vehicles/:vehicleId/routes')
  assignVehicleRoute(
    @CurrentTenantId() tenantId: string,
    @Param('vehicleId') vehicleId: string,
    @Body() dto: AssignVehicleRouteDto,
  ) {
    return this.fleetService.assignVehicleRoute(tenantId, vehicleId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Delete('vehicles/:vehicleId/routes/:routeId')
  unassignVehicleRoute(
    @CurrentTenantId() tenantId: string,
    @Param('vehicleId') vehicleId: string,
    @Param('routeId') routeId: string,
  ) {
    return this.fleetService.unassignVehicleRoute(tenantId, vehicleId, routeId);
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

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('crew/:crewMemberId')
  updateCrewMember(@CurrentTenantId() tenantId: string, @Param('crewMemberId') crewMemberId: string, @Body() dto: UpdateCrewMemberDto) {
    return this.fleetService.updateCrewMember(tenantId, crewMemberId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('crew/:crewMemberId/status')
  updateCrewStatus(@CurrentTenantId() tenantId: string, @Param('crewMemberId') crewMemberId: string, @Body() dto: UpdateCrewStatusDto) {
    return this.fleetService.updateCrewStatus(tenantId, crewMemberId, dto);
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

  @Roles('OWNER', 'ADMIN')
  @Patch('vehicles/documents/:documentId')
  updateDocument(@CurrentTenantId() tenantId: string, @Param('documentId') documentId: string, @Body() dto: UpdateDocumentDto) {
    return this.fleetService.updateDocument(tenantId, documentId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('vehicles/documents/:documentId')
  deleteDocument(@CurrentTenantId() tenantId: string, @Param('documentId') documentId: string) {
    return this.fleetService.deleteDocument(tenantId, documentId);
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

  // ---- Crew workforce scheduling (CrewProfile and friends) ----

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('crew/profiles')
  createCrewProfile(@CurrentTenantId() tenantId: string, @Body() dto: CreateCrewProfileDto) {
    return this.fleetService.createCrewProfile(tenantId, dto);
  }

  @Get('crew/profiles')
  listCrewProfiles(@CurrentTenantId() tenantId: string) {
    return this.fleetService.listCrewProfiles(tenantId);
  }

  @Get('crew/profiles/:crewProfileId')
  getCrewProfile(@CurrentTenantId() tenantId: string, @Param('crewProfileId') crewProfileId: string) {
    return this.fleetService.getCrewProfile(tenantId, crewProfileId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('crew/profiles/:crewProfileId')
  updateCrewProfile(
    @CurrentTenantId() tenantId: string,
    @Param('crewProfileId') crewProfileId: string,
    @Body() dto: UpdateCrewProfileDto,
  ) {
    return this.fleetService.updateCrewProfile(tenantId, crewProfileId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('crew/profiles/:crewProfileId')
  deleteCrewProfile(@CurrentTenantId() tenantId: string, @Param('crewProfileId') crewProfileId: string) {
    return this.fleetService.deleteCrewProfile(tenantId, crewProfileId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('crew/profiles/:crewProfileId/qualifications')
  createCrewQualification(
    @CurrentTenantId() tenantId: string,
    @Param('crewProfileId') crewProfileId: string,
    @Body() dto: CreateCrewQualificationDto,
  ) {
    return this.fleetService.createCrewQualification(tenantId, crewProfileId, dto);
  }

  @Get('crew/profiles/:crewProfileId/qualifications')
  listCrewQualifications(@CurrentTenantId() tenantId: string, @Param('crewProfileId') crewProfileId: string) {
    return this.fleetService.listCrewQualifications(tenantId, crewProfileId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('crew/qualifications/:qualificationId')
  updateCrewQualification(
    @CurrentTenantId() tenantId: string,
    @Param('qualificationId') qualificationId: string,
    @Body() dto: UpdateCrewQualificationDto,
  ) {
    return this.fleetService.updateCrewQualification(tenantId, qualificationId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('crew/qualifications/:qualificationId')
  deleteCrewQualification(@CurrentTenantId() tenantId: string, @Param('qualificationId') qualificationId: string) {
    return this.fleetService.deleteCrewQualification(tenantId, qualificationId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('crew/profiles/:crewProfileId/availability')
  createCrewAvailability(
    @CurrentTenantId() tenantId: string,
    @Param('crewProfileId') crewProfileId: string,
    @Body() dto: CreateCrewAvailabilityDto,
  ) {
    return this.fleetService.createCrewAvailability(tenantId, crewProfileId, dto);
  }

  @Get('crew/profiles/:crewProfileId/availability')
  listCrewAvailability(@CurrentTenantId() tenantId: string, @Param('crewProfileId') crewProfileId: string) {
    return this.fleetService.listCrewAvailability(tenantId, crewProfileId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('crew/availability/:availabilityId')
  updateCrewAvailability(
    @CurrentTenantId() tenantId: string,
    @Param('availabilityId') availabilityId: string,
    @Body() dto: UpdateCrewAvailabilityDto,
  ) {
    return this.fleetService.updateCrewAvailability(tenantId, availabilityId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('crew/availability/:availabilityId/status')
  updateCrewAvailabilityStatus(
    @CurrentTenantId() tenantId: string,
    @Param('availabilityId') availabilityId: string,
    @Body() dto: UpdateCrewAvailabilityStatusDto,
  ) {
    return this.fleetService.updateCrewAvailabilityStatus(tenantId, availabilityId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('crew/availability/:availabilityId')
  deleteCrewAvailability(@CurrentTenantId() tenantId: string, @Param('availabilityId') availabilityId: string) {
    return this.fleetService.deleteCrewAvailability(tenantId, availabilityId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('crew/profiles/:crewProfileId/duty-assignments')
  createCrewDutyAssignment(
    @CurrentTenantId() tenantId: string,
    @Param('crewProfileId') crewProfileId: string,
    @Body() dto: CreateCrewDutyAssignmentDto,
  ) {
    return this.fleetService.createCrewDutyAssignment(tenantId, crewProfileId, dto);
  }

  @Get('crew/profiles/:crewProfileId/duty-assignments')
  listCrewDutyAssignments(@CurrentTenantId() tenantId: string, @Param('crewProfileId') crewProfileId: string) {
    return this.fleetService.listCrewDutyAssignments(tenantId, crewProfileId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('crew/duty-assignments/:assignmentId')
  updateCrewDutyAssignment(
    @CurrentTenantId() tenantId: string,
    @Param('assignmentId') assignmentId: string,
    @Body() dto: UpdateCrewDutyAssignmentDto,
  ) {
    return this.fleetService.updateCrewDutyAssignment(tenantId, assignmentId, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Delete('crew/duty-assignments/:assignmentId')
  deleteCrewDutyAssignment(@CurrentTenantId() tenantId: string, @Param('assignmentId') assignmentId: string) {
    return this.fleetService.deleteCrewDutyAssignment(tenantId, assignmentId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('crew/profiles/:crewProfileId/allowances')
  createCrewAllowance(
    @CurrentTenantId() tenantId: string,
    @Param('crewProfileId') crewProfileId: string,
    @Body() dto: CreateCrewAllowanceDto,
  ) {
    return this.fleetService.createCrewAllowance(tenantId, crewProfileId, dto);
  }

  @Get('crew/profiles/:crewProfileId/allowances')
  listCrewAllowances(@CurrentTenantId() tenantId: string, @Param('crewProfileId') crewProfileId: string) {
    return this.fleetService.listCrewAllowances(tenantId, crewProfileId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('crew/allowances/:allowanceId')
  updateCrewAllowance(
    @CurrentTenantId() tenantId: string,
    @Param('allowanceId') allowanceId: string,
    @Body() dto: UpdateCrewAllowanceDto,
  ) {
    return this.fleetService.updateCrewAllowance(tenantId, allowanceId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('crew/allowances/:allowanceId')
  deleteCrewAllowance(@CurrentTenantId() tenantId: string, @Param('allowanceId') allowanceId: string) {
    return this.fleetService.deleteCrewAllowance(tenantId, allowanceId);
  }

  /** Scheduling's assign-crew hard gate (no bypass) - see SchedulingService.assignCrew. */
  @Internal('scheduling')
  @Get('internal/crew/:crewProfileId/assignment-check')
  checkCrewAssignment(
    @Param('crewProfileId') crewProfileId: string,
    @Query('tenantId') tenantId: string,
    @Query('startAt') startAt: string,
    @Query('endAt') endAt: string,
  ) {
    if (!startAt || !endAt) throw badRequest('window_required', 'Provide both startAt and endAt.');
    return this.fleetService.checkCrewAssignmentEligibility(tenantId, crewProfileId, new Date(startAt), new Date(endAt));
  }

  // ---- Vehicle maintenance / workshop (VehicleDefect, WorkOrder, WorkOrderLabor) ----

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'DRIVER')
  @Post('vehicles/:vehicleId/defects')
  createVehicleDefect(
    @CurrentTenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('vehicleId') vehicleId: string,
    @Body() dto: CreateVehicleDefectDto,
  ) {
    return this.fleetService.createVehicleDefect(tenantId, vehicleId, user.userId, dto);
  }

  @Get('vehicles/:vehicleId/defects')
  listVehicleDefects(@CurrentTenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.fleetService.listVehicleDefects(tenantId, vehicleId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('defects/:id')
  updateVehicleDefectStatus(
    @CurrentTenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateVehicleDefectStatusDto,
  ) {
    return this.fleetService.updateVehicleDefectStatus(tenantId, id, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('vehicles/:vehicleId/work-orders')
  createWorkOrder(
    @CurrentTenantId() tenantId: string,
    @Param('vehicleId') vehicleId: string,
    @Body() dto: CreateWorkOrderDto,
  ) {
    return this.fleetService.createWorkOrder(tenantId, vehicleId, dto);
  }

  @Get('vehicles/:vehicleId/work-orders')
  listWorkOrders(@CurrentTenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.fleetService.listWorkOrders(tenantId, vehicleId);
  }

  @Get('work-orders/:id')
  getWorkOrder(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.fleetService.getWorkOrder(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Patch('work-orders/:id')
  updateWorkOrder(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateWorkOrderDto) {
    return this.fleetService.updateWorkOrder(tenantId, id, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER')
  @Post('work-orders/:id/labor')
  createWorkOrderLabor(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: CreateWorkOrderLaborDto) {
    return this.fleetService.createWorkOrderLabor(tenantId, id, dto);
  }

  // ---- Fuel & consumables tracking ----

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'DRIVER')
  @Post('vehicles/:vehicleId/fuel-transactions')
  createFuelTransaction(
    @CurrentTenantId() tenantId: string,
    @Param('vehicleId') vehicleId: string,
    @Body() dto: CreateFuelTransactionDto,
  ) {
    return this.fleetService.createFuelTransaction(tenantId, vehicleId, dto);
  }

  @Get('vehicles/:vehicleId/fuel-transactions')
  listFuelTransactions(@CurrentTenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.fleetService.listFuelTransactions(tenantId, vehicleId);
  }
}
