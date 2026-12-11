import { Injectable, Logger } from '@nestjs/common';
import { badRequest, conflict, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type {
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

/** Scheduling-conflict check (PRD: minimum rest between duty assignments) - a simple constant,
 * not a configurable policy engine. */
const MIN_REST_HOURS = 8;
/** Matches the existing listExpiringDocuments default - a qualification expiring within this
 * many days of `asOf` reads as EXPIRING_SOON rather than VALID. */
const QUALIFICATION_EXPIRING_SOON_DAYS = 30;

type QualificationStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';

/** Strict, one-step-forward-only lifecycle - matches the enum's declared order in schema.prisma. */
const DEFECT_STATUS_ORDER = ['REPORTED', 'TRIAGED', 'IN_REPAIR', 'RESOLVED'] as const;
/** Strict, one-step-forward-only lifecycle - matches the enum's declared order in schema.prisma. */
const WORK_ORDER_STATUS_ORDER = [
  'REPORTED',
  'TRIAGED',
  'APPROVED',
  'PARTS_PENDING',
  'IN_PROGRESS',
  'QUALITY_CHECK',
  'RETURNED_TO_SERVICE',
  'CLOSED',
] as const;

/** A status may only move to the very next value in `order` - never skip ahead and never move
 * backward. Rejects with 400 otherwise (see task: "reject an out-of-order transition with 400"). */
function assertSequentialTransition(order: readonly string[], current: string, next: string) {
  if (current === next) return;
  const currentIndex = order.indexOf(current);
  const nextIndex = order.indexOf(next);
  if (nextIndex !== currentIndex + 1) {
    throw badRequest(
      'out_of_order_transition',
      `Cannot move from ${current} to ${next}; status must advance one step at a time in order: ${order.join(' -> ')}.`,
    );
  }
}

/** Fuel-anomaly heuristic (informational only - see task: never blocks recording the
 * transaction). Flags when quantityLiters is more than 2x the vehicle's average of its last 5
 * transactions, or when odometerReading regresses versus the most recent prior transaction. */
function detectFuelAnomaly(
  dto: { odometerReading: number; quantityLiters: number },
  recentTransactions: { odometerReading: number; quantityLiters: number }[],
): { anomalyFlag: boolean; anomalyReason: string | null } {
  const reasons: string[] = [];

  if (recentTransactions.length > 0) {
    const avgQuantity =
      recentTransactions.reduce((sum, t) => sum + t.quantityLiters, 0) / recentTransactions.length;
    if (avgQuantity > 0 && dto.quantityLiters > avgQuantity * 2) {
      reasons.push(
        `Quantity ${dto.quantityLiters}L is more than 2x the vehicle's average of its last ${recentTransactions.length} transaction(s) (${avgQuantity.toFixed(1)}L).`,
      );
    }

    const mostRecent = recentTransactions[0]!;
    if (dto.odometerReading < mostRecent.odometerReading) {
      reasons.push(
        `Odometer reading ${dto.odometerReading} is lower than the most recent prior transaction's reading (${mostRecent.odometerReading}).`,
      );
    }
  }

  return { anomalyFlag: reasons.length > 0, anomalyReason: reasons.length > 0 ? reasons.join(' ') : null };
}

@Injectable()
export class FleetService {
  private readonly logger = new Logger('FleetService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  async createSeatMap(tenantId: string, dto: CreateSeatMapDto) {
    const seatCount = dto.rows * dto.columns;
    const seats: { seatNumber: string; rowIndex: number; colIndex: number }[] = [];
    let seatNumber = 0;
    for (let row = 0; row < dto.rows; row++) {
      for (let col = 0; col < dto.columns; col++) {
        seatNumber += 1;
        seats.push({ seatNumber: String(seatNumber), rowIndex: row, colIndex: col });
      }
    }

    return this.prisma.seatMap.create({
      data: { tenantId, name: dto.name, rows: dto.rows, columns: dto.columns, seatCount, seats: { create: seats } },
      include: { seats: true },
    });
  }

  listSeatMaps(tenantId: string) {
    return this.prisma.seatMap.findMany({ where: { tenantId }, include: { seats: true } });
  }

  /** Only a seat map's `name` and individual seats' `type` can change - rows/columns/seatCount are
   * fixed at creation because Vehicle.capacity and existing seat references are keyed on them. */
  async updateSeatMap(tenantId: string, seatMapId: string, dto: UpdateSeatMapDto) {
    const existing = await this.prisma.seatMap.findFirst({ where: { id: seatMapId, tenantId }, include: { seats: true } });
    if (!existing) throw notFound('Seat map');

    if (dto.seats) {
      const validIds = new Set(existing.seats.map((s) => s.id));
      for (const seat of dto.seats) {
        if (!validIds.has(seat.id)) throw badRequest('unknown_seat', `Seat ${seat.id} does not belong to this seat map.`);
      }
      await this.prisma.$transaction(
        dto.seats.map((seat) => this.prisma.seat.update({ where: { id: seat.id }, data: { type: seat.type } })),
      );
    }
    if (dto.name) {
      await this.prisma.seatMap.update({ where: { id: seatMapId }, data: { name: dto.name } });
    }
    return this.prisma.seatMap.findFirst({ where: { id: seatMapId }, include: { seats: true } });
  }

  async createVehicle(tenantId: string, dto: CreateVehicleDto) {
    const vehicle = await this.prisma.vehicle.create({
      data: { tenantId, plateNumber: dto.plateNumber, capacity: dto.capacity, seatMapId: dto.seatMapId },
    });

    // Fire-and-forget usage metering: never let a metering failure affect a vehicle that
    // already succeeded. See PeersService.callPlatformBilling.
    this.peers.callPlatformBilling(tenantId, 'active_vehicles', 1).catch((error) => {
      this.logger.error(`Failed to report active_vehicles usage for tenant ${tenantId}: ${error}`);
    });

    return vehicle;
  }

  listVehicles(tenantId: string) {
    return this.prisma.vehicle.findMany({ where: { tenantId }, include: { seatMap: true, documents: true } });
  }

  async updateVehicle(tenantId: string, vehicleId: string, dto: UpdateVehicleDto) {
    const existing = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId } });
    if (!existing) throw notFound('Vehicle');
    return this.prisma.vehicle.update({ where: { id: vehicleId }, data: dto });
  }

  /**
   * Fleet has no DB-level foreign key to scheduling's trips (separate databases per service),
   * so this can't detect "a trip still references this vehicle" - same limitation as network's
   * route/stop delete. Retiring a vehicle (PATCH status=RETIRED) is the safe way to decommission
   * one that has trip history; this hard-deletes the Vehicle row and cascades its documents.
   */
  async deleteVehicle(tenantId: string, vehicleId: string) {
    const existing = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId } });
    if (!existing) throw notFound('Vehicle');
    await this.prisma.vehicle.delete({ where: { id: vehicleId } });
    return { id: vehicleId };
  }

  createCrewMember(tenantId: string, dto: CreateCrewMemberDto) {
    return this.prisma.crewMember.create({ data: { tenantId, ...dto } });
  }

  listCrewMembers(tenantId: string) {
    return this.prisma.crewMember.findMany({ where: { tenantId }, include: { documents: true } });
  }

  async updateCrewMember(tenantId: string, crewMemberId: string, dto: UpdateCrewMemberDto) {
    const existing = await this.prisma.crewMember.findFirst({ where: { id: crewMemberId, tenantId } });
    if (!existing) throw notFound('Crew member');
    return this.prisma.crewMember.update({ where: { id: crewMemberId }, data: dto });
  }

  async updateCrewStatus(tenantId: string, crewMemberId: string, dto: UpdateCrewStatusDto) {
    const existing = await this.prisma.crewMember.findFirst({ where: { id: crewMemberId, tenantId } });
    if (!existing) throw notFound('Crew member');
    return this.prisma.crewMember.update({ where: { id: crewMemberId }, data: { status: dto.status } });
  }

  async createDocument(tenantId: string, dto: CreateDocumentDto) {
    if (!dto.vehicleId && !dto.crewMemberId) {
      throw badRequest('target_required', 'A document must be attached to a vehicleId or a crewMemberId.');
    }
    if (dto.fileId) await this.peers.confirmFileExists(dto.fileId);
    return this.prisma.vehicleDocument.create({
      data: {
        tenantId,
        vehicleId: dto.vehicleId,
        crewMemberId: dto.crewMemberId,
        type: dto.type,
        documentNumber: dto.documentNumber,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
        expiresAt: new Date(dto.expiresAt),
        fileId: dto.fileId,
      },
    });
  }

  async updateDocument(tenantId: string, documentId: string, dto: UpdateDocumentDto) {
    const existing = await this.prisma.vehicleDocument.findFirst({ where: { id: documentId, tenantId } });
    if (!existing) throw notFound('Document');
    if (dto.fileId) await this.peers.confirmFileExists(dto.fileId);
    return this.prisma.vehicleDocument.update({
      where: { id: documentId },
      data: {
        type: dto.type,
        documentNumber: dto.documentNumber,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
        fileId: dto.fileId,
      },
    });
  }

  async deleteDocument(tenantId: string, documentId: string) {
    const existing = await this.prisma.vehicleDocument.findFirst({ where: { id: documentId, tenantId } });
    if (!existing) throw notFound('Document');
    await this.prisma.vehicleDocument.delete({ where: { id: documentId } });
    return { id: documentId };
  }

  /** Documents expiring within `withinDays` (default 30) — surfaced to dispatchers before trip assignment. */
  listExpiringDocuments(tenantId: string, withinDays = 30) {
    const threshold = new Date(Date.now() + withinDays * 86_400_000);
    return this.prisma.vehicleDocument.findMany({
      where: { tenantId, expiresAt: { lte: threshold } },
      include: { vehicle: true, crewMember: true },
      orderBy: { expiresAt: 'asc' },
    });
  }

  /** Document types whose expiry blocks assignment (PRD 6.4.3, SC-1, SC-3). */
  private async expiredBlockingDocumentTypes(where: { vehicleId?: string; crewMemberId?: string }) {
    const docs = await this.prisma.vehicleDocument.findMany({
      where: { ...where, expiresAt: { lt: new Date() } },
      select: { type: true },
    });
    return [...new Set(docs.map((d) => d.type))];
  }

  /**
   * Internal, read-only lookup for scheduling to validate a crew assignment. Additive:
   * `crewProfileId` resolves the CrewMember -> CrewProfile bridge (null if this CrewMember has
   * never been linked to a CrewProfile) so scheduling's assignCrew can look up eligibility data
   * starting from the CrewMember id it actually has, without a second round trip. See
   * SchedulingService.assignCrew for how a null crewProfileId is handled (eligibility gate is
   * skipped - no data available yet - rather than blocking the assignment).
   */
  async getCrewMemberForScheduling(tenantId: string, crewMemberId: string) {
    const crew = await this.prisma.crewMember.findFirst({ where: { id: crewMemberId, tenantId } });
    if (!crew) return null;
    const expiredDocumentTypes = await this.expiredBlockingDocumentTypes({ crewMemberId });
    const linkedProfile = await this.prisma.crewProfile.findFirst({
      where: { tenantId, crewMemberId },
      select: { id: true },
    });
    return {
      id: crew.id,
      tenantId: crew.tenantId,
      fullName: crew.fullName,
      role: crew.role,
      status: crew.status,
      hasBlockingExpiredDocuments: expiredDocumentTypes.length > 0,
      expiredDocumentTypes,
      crewProfileId: linkedProfile?.id ?? null,
    };
  }

  /** Internal, read-only shape for scheduling to snapshot at trip-creation time. Additive:
   * alongside the pre-existing document-expiry check, also surfaces any CRITICAL/unresolved
   * VehicleDefect so scheduling's VEHICLE_INSPECTION_CLEARED dispatch-readiness check can fail on
   * it too (see computeReadiness in services/scheduling for how this is consumed). */
  async getVehicleForScheduling(tenantId: string, vehicleId: string) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId },
      include: { seatMap: { include: { seats: true } } },
    });
    if (!vehicle) return null;
    const expiredDocumentTypes = await this.expiredBlockingDocumentTypes({ vehicleId });
    const criticalDefects = await this.prisma.vehicleDefect.findMany({
      where: { vehicleId, tenantId, severity: 'CRITICAL', status: { not: 'RESOLVED' } },
      select: { description: true },
    });
    return {
      id: vehicle.id,
      tenantId: vehicle.tenantId,
      plateNumber: vehicle.plateNumber,
      capacity: vehicle.capacity,
      status: vehicle.status,
      hasBlockingExpiredDocuments: expiredDocumentTypes.length > 0,
      expiredDocumentTypes,
      hasUnresolvedCriticalDefects: criticalDefects.length > 0,
      criticalDefectDescriptions: criticalDefects.map((d) => d.description),
      seatMap: {
        id: vehicle.seatMap.id,
        seats: vehicle.seatMap.seats.map((s) => ({ id: s.id, seatNumber: s.seatNumber, rowIndex: s.rowIndex, colIndex: s.colIndex, type: s.type })),
      },
    };
  }

  // ---- Vehicle <-> route assignments (fleet-planning only; routeId is opaque, see schema) ----

  async assignVehicleRoute(tenantId: string, vehicleId: string, dto: AssignVehicleRouteDto) {
    const vehicle = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId } });
    if (!vehicle) throw notFound('Vehicle');
    const existing = await this.prisma.vehicleRouteAssignment.findUnique({
      where: { vehicleId_routeId: { vehicleId, routeId: dto.routeId } },
    });
    if (existing) return existing;
    return this.prisma.vehicleRouteAssignment.create({ data: { tenantId, vehicleId, routeId: dto.routeId } });
  }

  async unassignVehicleRoute(tenantId: string, vehicleId: string, routeId: string) {
    const existing = await this.prisma.vehicleRouteAssignment.findFirst({ where: { vehicleId, routeId, tenantId } });
    if (!existing) throw notFound('Vehicle route assignment');
    await this.prisma.vehicleRouteAssignment.delete({ where: { id: existing.id } });
    return { vehicleId, routeId };
  }

  async listVehicleRoutes(tenantId: string, vehicleId: string) {
    const vehicle = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId } });
    if (!vehicle) throw notFound('Vehicle');
    const assignments = await this.prisma.vehicleRouteAssignment.findMany({ where: { vehicleId, tenantId } });
    return assignments.map((a) => a.routeId);
  }

  // ---- Crew workforce scheduling (CrewProfile and friends - see schema.prisma for why this
  // is a separate model family from CrewMember above) ----

  /**
   * Creates a CrewProfile, optionally linked to an existing CrewMember via `dto.crewMemberId`
   * (the bridge between the legacy CrewMember record and the newer crew-workforce model - see
   * schema.prisma's note on CrewProfile.crewMemberId). When `crewMemberId` is given: 404s if no
   * such CrewMember exists in this tenant, 409s if it already has a linked CrewProfile (at most
   * one per CrewMember). Omitting `crewMemberId` creates a standalone CrewProfile exactly as
   * before - fully backward compatible.
   */
  async createCrewProfile(tenantId: string, dto: CreateCrewProfileDto) {
    if (dto.crewMemberId) {
      const crewMember = await this.prisma.crewMember.findFirst({ where: { id: dto.crewMemberId, tenantId } });
      if (!crewMember) throw notFound('Crew member');
      const alreadyLinked = await this.prisma.crewProfile.findFirst({
        where: { tenantId, crewMemberId: dto.crewMemberId },
      });
      if (alreadyLinked) {
        throw conflict('crew_profile_already_linked', 'That crew member already has a linked crew profile.');
      }
    }
    return this.prisma.crewProfile.create({
      data: {
        tenantId,
        userId: dto.userId,
        role: dto.role,
        employeeNumber: dto.employeeNumber,
        crewMemberId: dto.crewMemberId,
      },
    });
  }

  listCrewProfiles(tenantId: string) {
    return this.prisma.crewProfile.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' } });
  }

  async getCrewProfile(tenantId: string, crewProfileId: string) {
    const profile = await this.prisma.crewProfile.findFirst({ where: { id: crewProfileId, tenantId } });
    if (!profile) throw notFound('Crew profile');
    return profile;
  }

  async updateCrewProfile(tenantId: string, crewProfileId: string, dto: UpdateCrewProfileDto) {
    await this.getCrewProfile(tenantId, crewProfileId);
    return this.prisma.crewProfile.update({ where: { id: crewProfileId }, data: dto });
  }

  async deleteCrewProfile(tenantId: string, crewProfileId: string) {
    await this.getCrewProfile(tenantId, crewProfileId);
    await this.prisma.crewProfile.delete({ where: { id: crewProfileId } });
    return { id: crewProfileId };
  }

  /**
   * Never persisted (see schema.prisma comment on CrewQualification) - derived from `expiresAt`
   * relative to `asOf`, which defaults to now for ordinary reads but is passed as a candidate
   * assignment's startAt by checkCrewAssignmentEligibility, so a qualification that will have
   * lapsed by the time of a *future* assignment is caught too, not just one already expired today.
   */
  private computeQualificationStatus(expiresAt: Date, asOf: Date = new Date()): QualificationStatus {
    if (expiresAt.getTime() <= asOf.getTime()) return 'EXPIRED';
    const soonThresholdMs = asOf.getTime() + QUALIFICATION_EXPIRING_SOON_DAYS * 86_400_000;
    return expiresAt.getTime() <= soonThresholdMs ? 'EXPIRING_SOON' : 'VALID';
  }

  private withQualificationStatus<T extends { expiresAt: Date }>(qualification: T): T & { status: QualificationStatus } {
    return { ...qualification, status: this.computeQualificationStatus(qualification.expiresAt) };
  }

  async createCrewQualification(tenantId: string, crewProfileId: string, dto: CreateCrewQualificationDto) {
    await this.getCrewProfile(tenantId, crewProfileId);
    const qualification = await this.prisma.crewQualification.create({
      data: {
        tenantId,
        crewProfileId,
        qualificationType: dto.qualificationType,
        referenceNumber: dto.referenceNumber,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
        expiresAt: new Date(dto.expiresAt),
      },
    });
    return this.withQualificationStatus(qualification);
  }

  async listCrewQualifications(tenantId: string, crewProfileId: string) {
    await this.getCrewProfile(tenantId, crewProfileId);
    const qualifications = await this.prisma.crewQualification.findMany({
      where: { tenantId, crewProfileId },
      orderBy: { expiresAt: 'asc' },
    });
    return qualifications.map((q) => this.withQualificationStatus(q));
  }

  async updateCrewQualification(tenantId: string, qualificationId: string, dto: UpdateCrewQualificationDto) {
    const existing = await this.prisma.crewQualification.findFirst({ where: { id: qualificationId, tenantId } });
    if (!existing) throw notFound('Crew qualification');
    const updated = await this.prisma.crewQualification.update({
      where: { id: qualificationId },
      data: {
        qualificationType: dto.qualificationType,
        referenceNumber: dto.referenceNumber,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
      },
    });
    return this.withQualificationStatus(updated);
  }

  async deleteCrewQualification(tenantId: string, qualificationId: string) {
    const existing = await this.prisma.crewQualification.findFirst({ where: { id: qualificationId, tenantId } });
    if (!existing) throw notFound('Crew qualification');
    await this.prisma.crewQualification.delete({ where: { id: qualificationId } });
    return { id: qualificationId };
  }

  async createCrewAvailability(tenantId: string, crewProfileId: string, dto: CreateCrewAvailabilityDto) {
    await this.getCrewProfile(tenantId, crewProfileId);
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    if (endAt <= startAt) throw badRequest('invalid_window', 'endAt must be after startAt.');
    return this.prisma.crewAvailability.create({
      data: { tenantId, crewProfileId, startAt, endAt, type: dto.type, reason: dto.reason },
    });
  }

  async listCrewAvailability(tenantId: string, crewProfileId: string) {
    await this.getCrewProfile(tenantId, crewProfileId);
    return this.prisma.crewAvailability.findMany({ where: { tenantId, crewProfileId }, orderBy: { startAt: 'desc' } });
  }

  async updateCrewAvailability(tenantId: string, availabilityId: string, dto: UpdateCrewAvailabilityDto) {
    const existing = await this.prisma.crewAvailability.findFirst({ where: { id: availabilityId, tenantId } });
    if (!existing) throw notFound('Crew availability');
    const startAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;
    if (endAt <= startAt) throw badRequest('invalid_window', 'endAt must be after startAt.');
    return this.prisma.crewAvailability.update({
      where: { id: availabilityId },
      data: { startAt, endAt, reason: dto.reason },
    });
  }

  async updateCrewAvailabilityStatus(tenantId: string, availabilityId: string, dto: UpdateCrewAvailabilityStatusDto) {
    const existing = await this.prisma.crewAvailability.findFirst({ where: { id: availabilityId, tenantId } });
    if (!existing) throw notFound('Crew availability');
    return this.prisma.crewAvailability.update({ where: { id: availabilityId }, data: { status: dto.status } });
  }

  async deleteCrewAvailability(tenantId: string, availabilityId: string) {
    const existing = await this.prisma.crewAvailability.findFirst({ where: { id: availabilityId, tenantId } });
    if (!existing) throw notFound('Crew availability');
    await this.prisma.crewAvailability.delete({ where: { id: availabilityId } });
    return { id: availabilityId };
  }

  async createCrewDutyAssignment(tenantId: string, crewProfileId: string, dto: CreateCrewDutyAssignmentDto) {
    await this.getCrewProfile(tenantId, crewProfileId);
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    if (endAt <= startAt) throw badRequest('invalid_window', 'endAt must be after startAt.');
    return this.prisma.crewDutyAssignment.create({
      data: { tenantId, crewProfileId, startAt, endAt, tripId: dto.tripId, notes: dto.notes },
    });
  }

  async listCrewDutyAssignments(tenantId: string, crewProfileId: string) {
    await this.getCrewProfile(tenantId, crewProfileId);
    return this.prisma.crewDutyAssignment.findMany({ where: { tenantId, crewProfileId }, orderBy: { startAt: 'desc' } });
  }

  /** Ordinary editing (e.g. correcting a wrong time range) - not a re-run of the
   * scheduling-conflict gate. See UpdateCrewDutyAssignmentDto. */
  async updateCrewDutyAssignment(tenantId: string, assignmentId: string, dto: UpdateCrewDutyAssignmentDto) {
    const existing = await this.prisma.crewDutyAssignment.findFirst({ where: { id: assignmentId, tenantId } });
    if (!existing) throw notFound('Crew duty assignment');
    const startAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;
    if (endAt <= startAt) throw badRequest('invalid_window', 'endAt must be after startAt.');
    return this.prisma.crewDutyAssignment.update({
      where: { id: assignmentId },
      data: { startAt, endAt, tripId: dto.tripId, notes: dto.notes },
    });
  }

  async deleteCrewDutyAssignment(tenantId: string, assignmentId: string) {
    const existing = await this.prisma.crewDutyAssignment.findFirst({ where: { id: assignmentId, tenantId } });
    if (!existing) throw notFound('Crew duty assignment');
    await this.prisma.crewDutyAssignment.delete({ where: { id: assignmentId } });
    return { id: assignmentId };
  }

  async createCrewAllowance(tenantId: string, crewProfileId: string, dto: CreateCrewAllowanceDto) {
    await this.getCrewProfile(tenantId, crewProfileId);
    return this.prisma.crewAllowance.create({
      data: { tenantId, crewProfileId, tripId: dto.tripId, amountCents: dto.amountCents, type: dto.type, note: dto.note },
    });
  }

  async listCrewAllowances(tenantId: string, crewProfileId: string) {
    await this.getCrewProfile(tenantId, crewProfileId);
    return this.prisma.crewAllowance.findMany({ where: { tenantId, crewProfileId }, orderBy: { createdAt: 'desc' } });
  }

  async updateCrewAllowance(tenantId: string, allowanceId: string, dto: UpdateCrewAllowanceDto) {
    const existing = await this.prisma.crewAllowance.findFirst({ where: { id: allowanceId, tenantId } });
    if (!existing) throw notFound('Crew allowance');
    return this.prisma.crewAllowance.update({ where: { id: allowanceId }, data: dto });
  }

  async deleteCrewAllowance(tenantId: string, allowanceId: string) {
    const existing = await this.prisma.crewAllowance.findFirst({ where: { id: allowanceId, tenantId } });
    if (!existing) throw notFound('Crew allowance');
    await this.prisma.crewAllowance.delete({ where: { id: allowanceId } });
    return { id: allowanceId };
  }

  /**
   * Internal, read-only eligibility check for scheduling's assign-crew gate - the one hard
   * validation with no bypass (PRD item 6). Takes a CrewProfile id (a separate id space from
   * CrewMember - see schema.prisma); scheduling resolves driverId/conductorId (CrewMember ids)
   * to a CrewProfile id via the CrewProfile.crewMemberId bridge before calling this (see
   * getCrewMemberForScheduling above and SchedulingService.assignCrew) and skips this check
   * entirely when there's no linked CrewProfile yet, rather than calling it with the wrong id
   * space. In order: (a) no qualification EXPIRED as of `startAt`, (b) no APPROVED
   * leave/unavailability overlapping the window, (c) no existing duty assignment overlapping the
   * window, (d) at least MIN_REST_HOURS since the end of the immediately preceding duty
   * assignment. Every failing check appends a human-readable reason rather than
   * short-circuiting, so a caller sees everything wrong in one round trip.
   */
  async checkCrewAssignmentEligibility(tenantId: string, crewProfileId: string, startAt: Date, endAt: Date) {
    const profile = await this.prisma.crewProfile.findFirst({ where: { id: crewProfileId, tenantId } });
    if (!profile) throw notFound('Crew profile');

    const reasons: string[] = [];

    const qualifications = await this.prisma.crewQualification.findMany({ where: { crewProfileId } });
    for (const qualification of qualifications) {
      if (this.computeQualificationStatus(qualification.expiresAt, startAt) === 'EXPIRED') {
        reasons.push(
          `Qualification "${qualification.qualificationType}" expired on ${qualification.expiresAt.toISOString().slice(0, 10)}.`,
        );
      }
    }

    const overlappingLeave = await this.prisma.crewAvailability.findFirst({
      where: { crewProfileId, status: 'APPROVED', startAt: { lt: endAt }, endAt: { gt: startAt } },
    });
    if (overlappingLeave) {
      reasons.push(
        `Approved ${overlappingLeave.type.toLowerCase()} from ${overlappingLeave.startAt.toISOString()} to ${overlappingLeave.endAt.toISOString()} overlaps this window.`,
      );
    }

    const overlappingDuty = await this.prisma.crewDutyAssignment.findFirst({
      where: { crewProfileId, startAt: { lt: endAt }, endAt: { gt: startAt } },
    });
    if (overlappingDuty) {
      reasons.push(
        `Already has a duty assignment from ${overlappingDuty.startAt.toISOString()} to ${overlappingDuty.endAt.toISOString()} overlapping this window.`,
      );
    }

    const lastAssignment = await this.prisma.crewDutyAssignment.findFirst({
      where: { crewProfileId, endAt: { lte: startAt } },
      orderBy: { endAt: 'desc' },
    });
    if (lastAssignment) {
      const restHours = (startAt.getTime() - lastAssignment.endAt.getTime()) / 3_600_000;
      if (restHours < MIN_REST_HOURS) {
        reasons.push(
          `Only ${restHours.toFixed(1)}h rest since the previous assignment ended (${lastAssignment.endAt.toISOString()}); minimum is ${MIN_REST_HOURS}h.`,
        );
      }
    }

    return { eligible: reasons.length === 0, reasons };
  }

  // ---- Vehicle maintenance / workshop (VehicleDefect, WorkOrder, WorkOrderLabor) ----

  async getVehicleOrThrow(tenantId: string, vehicleId: string) {
    const vehicle = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId } });
    if (!vehicle) throw notFound('Vehicle');
    return vehicle;
  }

  async createVehicleDefect(tenantId: string, vehicleId: string, reportedByUserId: string, dto: CreateVehicleDefectDto) {
    await this.getVehicleOrThrow(tenantId, vehicleId);
    return this.prisma.vehicleDefect.create({
      data: {
        tenantId,
        vehicleId,
        reportedByUserId,
        description: dto.description,
        severity: dto.severity,
      },
    });
  }

  async listVehicleDefects(tenantId: string, vehicleId: string) {
    await this.getVehicleOrThrow(tenantId, vehicleId);
    return this.prisma.vehicleDefect.findMany({ where: { tenantId, vehicleId }, orderBy: { reportedAt: 'desc' } });
  }

  async getVehicleDefect(tenantId: string, defectId: string) {
    const defect = await this.prisma.vehicleDefect.findFirst({ where: { id: defectId, tenantId } });
    if (!defect) throw notFound('Vehicle defect');
    return defect;
  }

  /** PATCH /defects/:id - status only moves one step at a time through DEFECT_STATUS_ORDER
   * (REPORTED -> TRIAGED -> IN_REPAIR -> RESOLVED); an out-of-order request is rejected with 400. */
  async updateVehicleDefectStatus(tenantId: string, defectId: string, dto: UpdateVehicleDefectStatusDto) {
    const existing = await this.getVehicleDefect(tenantId, defectId);
    assertSequentialTransition(DEFECT_STATUS_ORDER, existing.status, dto.status);
    return this.prisma.vehicleDefect.update({
      where: { id: defectId },
      data: {
        status: dto.status,
        resolvedAt: dto.status === 'RESOLVED' ? new Date() : existing.resolvedAt,
      },
    });
  }

  async createWorkOrder(tenantId: string, vehicleId: string, dto: CreateWorkOrderDto) {
    await this.getVehicleOrThrow(tenantId, vehicleId);
    if (dto.defectId) {
      const defect = await this.prisma.vehicleDefect.findFirst({ where: { id: dto.defectId, tenantId, vehicleId } });
      if (!defect) throw notFound('Vehicle defect');
    }
    return this.prisma.workOrder.create({
      data: {
        tenantId,
        vehicleId,
        defectId: dto.defectId,
        description: dto.description,
        estimatedCostCents: dto.estimatedCostCents,
      },
    });
  }

  async listWorkOrders(tenantId: string, vehicleId: string) {
    await this.getVehicleOrThrow(tenantId, vehicleId);
    return this.prisma.workOrder.findMany({ where: { tenantId, vehicleId }, orderBy: { openedAt: 'desc' } });
  }

  async getWorkOrder(tenantId: string, workOrderId: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: { labor: { orderBy: { createdAt: 'asc' } } },
    });
    if (!workOrder) throw notFound('Work order');
    return workOrder;
  }

  /** PATCH /work-orders/:id - `status` (if present) must advance one step at a time through
   * WORK_ORDER_STATUS_ORDER, same strict rule as defects; cost fields may be set at any point
   * alongside it. */
  async updateWorkOrder(tenantId: string, workOrderId: string, dto: UpdateWorkOrderDto) {
    const existing = await this.prisma.workOrder.findFirst({ where: { id: workOrderId, tenantId } });
    if (!existing) throw notFound('Work order');
    if (dto.status) assertSequentialTransition(WORK_ORDER_STATUS_ORDER, existing.status, dto.status);
    return this.prisma.workOrder.update({
      where: { id: workOrderId },
      data: {
        status: dto.status,
        estimatedCostCents: dto.estimatedCostCents,
        actualCostCents: dto.actualCostCents,
        closedAt: dto.status === 'CLOSED' ? new Date() : existing.closedAt,
      },
    });
  }

  async createWorkOrderLabor(tenantId: string, workOrderId: string, dto: CreateWorkOrderLaborDto) {
    const workOrder = await this.prisma.workOrder.findFirst({ where: { id: workOrderId, tenantId } });
    if (!workOrder) throw notFound('Work order');
    return this.prisma.workOrderLabor.create({
      data: {
        tenantId,
        workOrderId,
        technicianUserId: dto.technicianUserId,
        hours: dto.hours,
        note: dto.note,
      },
    });
  }

  // ---- Fuel & consumables tracking ----

  async createFuelTransaction(tenantId: string, vehicleId: string, dto: CreateFuelTransactionDto) {
    await this.getVehicleOrThrow(tenantId, vehicleId);

    const recentTransactions = await this.prisma.fuelTransaction.findMany({
      where: { tenantId, vehicleId },
      orderBy: { occurredAt: 'desc' },
      take: 5,
      select: { odometerReading: true, quantityLiters: true },
    });

    const { anomalyFlag, anomalyReason } = detectFuelAnomaly(dto, recentTransactions);
    const totalCostCents = Math.round(dto.unitPriceCents * dto.quantityLiters);

    return this.prisma.fuelTransaction.create({
      data: {
        tenantId,
        vehicleId,
        driverUserId: dto.driverUserId,
        odometerReading: dto.odometerReading,
        quantityLiters: dto.quantityLiters,
        unitPriceCents: dto.unitPriceCents,
        totalCostCents,
        supplierName: dto.supplierName,
        receiptReference: dto.receiptReference,
        occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
        location: dto.location,
        anomalyFlag,
        anomalyReason,
      },
    });
  }

  async listFuelTransactions(tenantId: string, vehicleId: string) {
    await this.getVehicleOrThrow(tenantId, vehicleId);
    return this.prisma.fuelTransaction.findMany({ where: { tenantId, vehicleId }, orderBy: { occurredAt: 'desc' } });
  }
}
