import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError, badRequest, emitEvent, formatEthiopian, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { DISPATCH_CHECKLIST_ITEMS } from './scheduling.dto.js';
import type {
  AssignCrewDto,
  CreateScheduleDto,
  CreateTripDto,
  DelayTripDto,
  DispatchChecklistItemValue,
  GenerateTripsDto,
  RescheduleTripDto,
  UpdateReadinessItemDto,
} from './scheduling.dto.js';

type TripStatus = 'SCHEDULED' | 'BOARDING' | 'DEPARTED' | 'DELAYED' | 'COMPLETED' | 'CANCELLED';
export type ChecklistStatus = 'PENDING' | 'PASSED' | 'FAILED' | 'NOT_APPLICABLE';

export interface ChecklistResult {
  item: DispatchChecklistItemValue;
  status: ChecklistStatus;
  note: string | null;
  checkedAt: Date | null;
  checkedByUserId: string | null;
}

const TRIP_TRANSITIONS: Record<TripStatus, TripStatus[]> = {
  SCHEDULED: ['BOARDING', 'CANCELLED', 'DELAYED'],
  BOARDING: ['DEPARTED', 'CANCELLED', 'DELAYED'],
  DELAYED: ['BOARDING', 'DEPARTED', 'CANCELLED'],
  DEPARTED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

/** Surfaces the Ethiopian calendar date alongside the Gregorian one (PRD: dual clock/calendar). */
function withEthiopianDate<T extends { departureAt: Date }>(trip: T): T & { departureAtEthiopian: string } {
  return { ...trip, departureAtEthiopian: formatEthiopian(trip.departureAt) };
}

@Injectable()
export class SchedulingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  createSchedule(tenantId: string, dto: CreateScheduleDto) {
    return this.prisma.schedule.create({
      data: {
        tenantId,
        routeId: dto.routeId,
        vehicleId: dto.vehicleId,
        departureTime: dto.departureTime,
        daysOfWeek: dto.daysOfWeek,
        basePriceCents: dto.basePriceCents,
        effectiveFrom: new Date(dto.effectiveFrom),
        effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : null,
      },
    });
  }

  listSchedules(tenantId: string) {
    return this.prisma.schedule.findMany({ where: { tenantId } });
  }

  async generateTrips(tenantId: string, scheduleId: string, dto: GenerateTripsDto) {
    const schedule = await this.prisma.schedule.findFirst({ where: { id: scheduleId, tenantId } });
    if (!schedule) throw notFound('Schedule');
    if (!schedule.vehicleId) throw badRequest('vehicle_required', 'Schedule has no vehicle assigned yet.');

    const [hour = 0, minute = 0] = schedule.departureTime.split(':').map(Number);
    const from = new Date(dto.from);
    const to = new Date(dto.to);
    const created = [];

    for (let day = new Date(from); day <= to; day.setDate(day.getDate() + 1)) {
      if (!schedule.daysOfWeek.includes(day.getDay())) continue;
      const departureAt = new Date(day);
      departureAt.setHours(hour, minute, 0, 0);
      if (departureAt < schedule.effectiveFrom) continue;
      if (schedule.effectiveTo && departureAt > schedule.effectiveTo) continue;

      const trip = await this.createTrip(tenantId, {
        routeId: schedule.routeId,
        vehicleId: schedule.vehicleId,
        departureAt: departureAt.toISOString(),
        basePriceCents: schedule.basePriceCents,
        currency: schedule.currency,
        scheduleId: schedule.id,
      });
      created.push(trip);
    }

    return created;
  }

  async createTrip(tenantId: string, dto: CreateTripDto) {
    const route = await this.peers.getRoute(tenantId, dto.routeId);
    if (route.stops.length < 2) throw badRequest('route_too_short', "Route needs at least an origin and a destination.");

    const vehicle = await this.peers.getVehicle(tenantId, dto.vehicleId);
    if (vehicle.status !== 'ACTIVE') {
      throw badRequest('vehicle_not_active', `Vehicle is ${vehicle.status.toLowerCase()} and cannot be assigned to a trip.`);
    }
    if (vehicle.hasBlockingExpiredDocuments) {
      throw badRequest(
        'vehicle_documents_expired',
        `Vehicle has expired documents (${vehicle.expiredDocumentTypes.join(', ')}) and cannot be assigned to a trip.`,
      );
    }
    const departureAt = new Date(dto.departureAt);

    return this.prisma.$transaction(async (tx) => {
      const trip = await tx.trip.create({
        data: {
          tenantId,
          scheduleId: dto.scheduleId,
          routeId: dto.routeId,
          vehicleId: dto.vehicleId,
          departureAt,
          basePriceCents: dto.basePriceCents,
          currency: dto.currency ?? 'ETB',
          tripType: dto.tripType ?? 'PASSENGER',
          cargoCapacityKg: dto.cargoCapacityKg,
        },
      });

      await tx.tripStop.createMany({
        data: route.stops.map((stop) => ({
          tripId: trip.id,
          stopId: stop.stopId,
          sequence: stop.sequence,
          scheduledArrivalAt: new Date(departureAt.getTime() + stop.offsetMinutes * 60_000),
          scheduledDepartureAt: new Date(departureAt.getTime() + stop.offsetMinutes * 60_000),
        })),
      });

      // Seed the pre-departure dispatch-readiness checklist. VEHICLE_ASSIGNED/CREW_ASSIGNED/
      // VEHICLE_INSPECTION_CLEARED start PENDING and are recomputed from live trip/fleet state
      // on every readiness check (see computeReadiness). MANIFEST_READY/NO_UNRESOLVED_EXCEPTIONS
      // have no automatic check wired up in this release, so they default to PASSED rather than
      // PENDING - see the notes on each row for the documented rationale.
      const now = new Date();
      await tx.dispatchChecklist.createMany({
        data: [
          { tripId: trip.id, item: 'VEHICLE_ASSIGNED', status: 'PENDING' },
          { tripId: trip.id, item: 'CREW_ASSIGNED', status: 'PENDING' },
          { tripId: trip.id, item: 'VEHICLE_INSPECTION_CLEARED', status: 'PENDING' },
          {
            tripId: trip.id,
            item: 'MANIFEST_READY',
            status: 'PASSED',
            checkedAt: now,
            note: 'Defaulted to PASSED: no booking/inventory integration wired up yet to check for a confirmed booking on this trip.',
          },
          {
            tripId: trip.id,
            item: 'NO_UNRESOLVED_EXCEPTIONS',
            status: 'PASSED',
            checkedAt: now,
            note: 'Defaulted to PASSED: no exception-tracking integration wired up yet (services/compliance has an EmergencyIncident concept tied to trips, but no internal endpoint to query it from here).',
          },
        ],
      });

      return trip;
    });
  }

  async listTrips(
    tenantId: string,
    filters: { routeId?: string; vehicleId?: string; date?: string; from?: string; to?: string; status?: string; tripType?: string },
  ) {
    const where: Record<string, unknown> = { tenantId };
    if (filters.routeId) where.routeId = filters.routeId;
    if (filters.vehicleId) where.vehicleId = filters.vehicleId;
    if (filters.status) where.status = filters.status;
    if (filters.tripType) where.tripType = filters.tripType;
    if (filters.date) {
      const start = new Date(filters.date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      where.departureAt = { gte: start, lt: end };
    } else if (filters.from || filters.to) {
      // Standard date-range filter, independent of the single-day `date` shorthand above.
      const range: Record<string, Date> = {};
      if (filters.from) range.gte = new Date(filters.from);
      if (filters.to) range.lte = new Date(filters.to);
      where.departureAt = range;
    }
    const trips = await this.prisma.trip.findMany({ where, orderBy: { departureAt: 'asc' } });
    return trips.map(withEthiopianDate);
  }

  /**
   * Internal, cross-tenant: trips between two stops on (optionally) a date, for marketplace-listed
   * routes across every tenant that opted in. Same composition as the tenant-scoped flow
   * (services/search/src/search.service.ts calls network for routes, then this service per route
   * for trips) - just fanned out over routes that belong to different tenants, reusing `listTrips`
   * per route with that route's own owning tenantId rather than one caller tenant.
   */
  async listMarketplaceTrips(fromStopId: string, toStopId: string, date?: string) {
    const routes = await this.peers.findMarketplaceRoutesBetween(fromStopId, toStopId);
    const results = await Promise.all(
      routes.map(async (route) => {
        const trips = await this.listTrips(route.tenantId, { routeId: route.id, date });
        return trips.map((trip) => ({ ...trip, routeName: route.name }));
      }),
    );
    return results.flat();
  }

  /** Dispatch board: trips departing within `withinMinutes` that haven't left yet (polling-friendly). */
  async listUpcomingDepartures(tenantId: string, withinMinutes: number) {
    const now = new Date();
    const horizon = new Date(now.getTime() + withinMinutes * 60_000);
    const trips = await this.prisma.trip.findMany({
      where: {
        tenantId,
        status: { in: ['SCHEDULED', 'BOARDING', 'DELAYED'] },
        departureAt: { gte: now, lte: horizon },
      },
      orderBy: { departureAt: 'asc' },
    });
    return trips.map(withEthiopianDate);
  }

  async getTrip(tenantId: string, tripId: string) {
    const trip = await this.prisma.trip.findFirst({
      where: { id: tripId, tenantId },
      include: { tripStops: { orderBy: { sequence: 'asc' } } },
    });
    if (!trip) throw notFound('Trip');
    return withEthiopianDate(trip);
  }

  /** Internal, read-only summary for Booking to validate a hold/confirm against the trip's current state. */
  async getTripSummary(tenantId: string, tripId: string) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');
    return {
      id: trip.id,
      tenantId: trip.tenantId,
      routeId: trip.routeId,
      status: trip.status,
      basePriceCents: trip.basePriceCents,
      currency: trip.currency,
      tripType: trip.tripType,
    };
  }

  /** Internal, read-only shape for Inventory to lazily mirror a trip's seats and stop sequence. */
  async getSeatSnapshot(tenantId: string, tripId: string) {
    const trip = await this.prisma.trip.findFirst({
      where: { id: tripId, tenantId },
      include: { tripStops: { orderBy: { sequence: 'asc' } } },
    });
    if (!trip) throw notFound('Trip');
    const vehicle = await this.peers.getVehicle(tenantId, trip.vehicleId);
    return {
      tripId: trip.id,
      tenantId: trip.tenantId,
      tripStops: trip.tripStops.map((s) => ({ stopId: s.stopId, sequence: s.sequence })),
      seats: vehicle.seatMap.seats,
    };
  }

  /**
   * Dispatch: assigns the driver and/or conductor for a trip, after confirming each exists in
   * fleet (role/status/document checks, unchanged) AND, IF that CrewMember has been bridged onto
   * fleet's newer CrewProfile workforce model, passing fleet's crew workforce-scheduling
   * eligibility gate (qualification expiry, leave/duty overlap, rest-hour buffer - see
   * FleetService.checkCrewAssignmentEligibility). dto.driverId/conductorId are CrewMember ids,
   * a separate id space from CrewProfile.id (see fleet's schema.prisma) - the eligibility check
   * needs a CrewProfile id, so it's resolved via InternalCrewMember.crewProfileId (fleet's
   * CrewProfile.crewMemberId bridge), already returned by the getCrewMember call just above. A
   * CrewMember with no linked CrewProfile (crewProfileId null - not yet migrated onto the new
   * workforce system) has no eligibility data available: the gate is skipped and the assignment
   * is allowed, same backward-compatibility pattern as computeReadiness's zero-checklist-rows
   * skip (absence of data means "allow", never "block everyone not yet migrated"). When a
   * CrewProfile IS linked, the gate is a hard, no-bypass check: ineligible rejects with 409 and
   * the reasons; the only way past it is to fix the underlying condition in fleet (renew the
   * qualification, clear the conflicting assignment) and retry. The candidate window checked is
   * [departureAt, last stop's scheduledArrivalAt] (falling back to departureAt itself if the trip
   * has no stop timings yet).
   */
  async assignCrew(tenantId: string, tripId: string, dto: AssignCrewDto) {
    const trip = await this.prisma.trip.findFirst({
      where: { id: tripId, tenantId },
      include: { tripStops: { orderBy: { sequence: 'desc' }, take: 1 } },
    });
    if (!trip) throw notFound('Trip');
    if (!dto.driverId && !dto.conductorId) {
      throw badRequest('crew_required', 'Provide at least a driverId or a conductorId.');
    }

    let driverCrewProfileId: string | null = null;
    let conductorCrewProfileId: string | null = null;

    if (dto.driverId) {
      const driver = await this.peers.getCrewMember(tenantId, dto.driverId);
      if (driver.role !== 'DRIVER') throw badRequest('wrong_role', 'That crew member is not registered as a driver.');
      if (driver.status !== 'ACTIVE') throw badRequest('crew_inactive', 'That driver is suspended.');
      if (driver.hasBlockingExpiredDocuments) {
        throw badRequest(
          'crew_documents_expired',
          `Driver has expired documents (${driver.expiredDocumentTypes.join(', ')}) and cannot be assigned (PRD SC-3).`,
        );
      }
      driverCrewProfileId = driver.crewProfileId;
    }
    if (dto.conductorId) {
      const conductor = await this.peers.getCrewMember(tenantId, dto.conductorId);
      if (conductor.role !== 'CONDUCTOR') throw badRequest('wrong_role', 'That crew member is not registered as a conductor.');
      if (conductor.status !== 'ACTIVE') throw badRequest('crew_inactive', 'That conductor is suspended.');
      if (conductor.hasBlockingExpiredDocuments) {
        throw badRequest(
          'crew_documents_expired',
          `Conductor has expired documents (${conductor.expiredDocumentTypes.join(', ')}) and cannot be assigned.`,
        );
      }
      conductorCrewProfileId = conductor.crewProfileId;
    }

    const startAt = trip.departureAt;
    const lastStop = trip.tripStops[0];
    const endAt = lastStop?.scheduledArrivalAt ?? trip.departureAt;

    if (dto.driverId && driverCrewProfileId) {
      const check = await this.peers.checkCrewAssignmentEligibility(tenantId, driverCrewProfileId, startAt, endAt);
      if (!check.eligible) {
        throw new AppError(HttpStatus.CONFLICT, 'crew_ineligible', 'The driver is not eligible for this assignment window.', {
          role: 'DRIVER',
          reasons: check.reasons,
        });
      }
    }
    if (dto.conductorId && conductorCrewProfileId) {
      const check = await this.peers.checkCrewAssignmentEligibility(tenantId, conductorCrewProfileId, startAt, endAt);
      if (!check.eligible) {
        throw new AppError(HttpStatus.CONFLICT, 'crew_ineligible', 'The conductor is not eligible for this assignment window.', {
          role: 'CONDUCTOR',
          reasons: check.reasons,
        });
      }
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: { driverId: dto.driverId, conductorId: dto.conductorId },
    });
  }

  /**
   * Reschedule a trip's time, vehicle and/or route before it departs. Scheduling has no
   * visibility into Booking's confirmed-seat data (separate service, separate database), so
   * as a conservative safety proxy: any reschedule is allowed while SCHEDULED or BOARDING, but
   * a vehicle or route change (which can shrink capacity or change the stop sequence under an
   * already-sold trip) is only allowed while still SCHEDULED - the earliest state, before any
   * passenger-facing sale is likely to have happened.
   */
  async rescheduleTrip(tenantId: string, tripId: string, dto: RescheduleTripDto) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');
    if (!dto.departureAt && !dto.vehicleId && !dto.routeId) {
      throw badRequest('nothing_to_update', 'Provide at least one of departureAt, vehicleId, routeId.');
    }
    if (trip.status !== 'SCHEDULED' && trip.status !== 'BOARDING') {
      throw badRequest('trip_not_reschedulable', `Cannot reschedule a trip that is ${trip.status.toLowerCase()}.`);
    }
    const changesVehicleOrRoute = Boolean(dto.vehicleId || dto.routeId);
    if (changesVehicleOrRoute && trip.status !== 'SCHEDULED') {
      throw badRequest(
        'reschedule_locked',
        'Vehicle or route can only be changed while the trip is still SCHEDULED (boarding may already have sold seats).',
      );
    }

    const routeId = dto.routeId ?? trip.routeId;
    const vehicleId = dto.vehicleId ?? trip.vehicleId;
    const departureAt = dto.departureAt ? new Date(dto.departureAt) : trip.departureAt;

    const route = await this.peers.getRoute(tenantId, routeId);
    if (route.stops.length < 2) throw badRequest('route_too_short', 'Route needs at least an origin and a destination.');

    if (dto.vehicleId) {
      const vehicle = await this.peers.getVehicle(tenantId, vehicleId);
      if (vehicle.status !== 'ACTIVE') {
        throw badRequest('vehicle_not_active', `Vehicle is ${vehicle.status.toLowerCase()} and cannot be assigned to a trip.`);
      }
      if (vehicle.hasBlockingExpiredDocuments) {
        throw badRequest(
          'vehicle_documents_expired',
          `Vehicle has expired documents (${vehicle.expiredDocumentTypes.join(', ')}) and cannot be assigned to a trip.`,
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.trip.update({
        where: { id: tripId },
        data: { routeId, vehicleId, departureAt },
      });

      // Stop timings are a frozen snapshot taken at creation time; any change to departureAt
      // or routeId invalidates them, so regenerate from the (possibly new) route.
      await tx.tripStop.deleteMany({ where: { tripId } });
      await tx.tripStop.createMany({
        data: route.stops.map((stop) => ({
          tripId,
          stopId: stop.stopId,
          sequence: stop.sequence,
          scheduledArrivalAt: new Date(departureAt.getTime() + stop.offsetMinutes * 60_000),
          scheduledDepartureAt: new Date(departureAt.getTime() + stop.offsetMinutes * 60_000),
        })),
      });

      return updated;
    });
  }

  /**
   * Hard-deletes a trip. Only allowed while SCHEDULED, as a conservative proxy for "nothing
   * has been booked yet" - Scheduling has no cross-service visibility into Booking's confirmed
   * seats, so this cannot verify that directly. An operator who needs to remove a trip that
   * already has bookings should cancel it instead (status -> CANCELLED), which Booking's own
   * flows react to; this delete is for pure mistakes (wrong vehicle/time typo'd in) before
   * anyone could have booked it.
   */
  async deleteTrip(tenantId: string, tripId: string) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');
    if (trip.status !== 'SCHEDULED') {
      throw badRequest(
        'trip_not_deletable',
        `Cannot delete a trip that is ${trip.status.toLowerCase()}. Cancel it instead so any existing bookings are handled.`,
      );
    }
    await this.prisma.trip.delete({ where: { id: tripId } });
    return { id: tripId, deleted: true };
  }

  async updateStatus(tenantId: string, tripId: string, status: TripStatus) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');

    const allowed = TRIP_TRANSITIONS[trip.status as TripStatus];
    if (!allowed.includes(status)) {
      throw badRequest('invalid_transition', `Cannot move a trip from ${trip.status} to ${status}.`);
    }

    if (status === 'BOARDING' && !trip.tripDispatchApprovedAt) {
      // Backward compatibility: a trip with zero dispatch_checklist rows at all predates this
      // feature and never gets gated by it. A trip with rows (seeded at creation, or touched
      // later via PATCH /readiness/:item) requires an explicit dispatch-approval record first.
      const checklistRowCount = await this.prisma.dispatchChecklist.count({ where: { tripId } });
      if (checklistRowCount > 0) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'dispatch_approval_required',
          'This trip has a dispatch-readiness checklist and has not been dispatch-approved yet. Call POST /trips/:tripId/dispatch-approval first.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const data: Record<string, unknown> = { status };
      if (status === 'DEPARTED' && !trip.actualDepartureTime) data.actualDepartureTime = new Date();
      if (status === 'COMPLETED' && !trip.actualArrivalTime) data.actualArrivalTime = new Date();

      const updated = await tx.trip.update({ where: { id: tripId }, data });
      if (status === 'DEPARTED') {
        await emitEvent(tx, 'scheduling-service', 'trip.departed', tripId, { tenantId, tripId });
      } else if (status === 'COMPLETED') {
        await emitEvent(tx, 'scheduling-service', 'trip.completed', tripId, { tenantId, tripId });
      }
      return updated;
    });
  }

  /**
   * Marks a trip DELAYED and pushes out its departure time (and the frozen stop-timing
   * snapshot by the same delta, so TripStop timings stay consistent with the new departure).
   * No outbox event is emitted yet - notification/dispatch alerting on this is a separate
   * concern, left for whichever service wires up trip-delay notifications.
   */
  async delayTrip(tenantId: string, tripId: string, dto: DelayTripDto) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId }, include: { tripStops: true } });
    if (!trip) throw notFound('Trip');
    if (!dto.delayMinutes && !dto.newDepartureTime) {
      throw badRequest('delay_amount_required', 'Provide either delayMinutes or newDepartureTime.');
    }
    if (trip.status === 'DEPARTED' || trip.status === 'COMPLETED' || trip.status === 'CANCELLED') {
      throw badRequest('trip_not_delayable', `Cannot delay a trip that is already ${trip.status.toLowerCase()}.`);
    }

    const newDepartureAt = dto.newDepartureTime
      ? new Date(dto.newDepartureTime)
      : new Date(trip.departureAt.getTime() + dto.delayMinutes! * 60_000);
    const deltaMs = newDepartureAt.getTime() - trip.departureAt.getTime();

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.trip.update({
        where: { id: tripId },
        data: { status: 'DELAYED', departureAt: newDepartureAt, delayReason: dto.reason },
      });

      for (const stop of trip.tripStops) {
        await tx.tripStop.update({
          where: { id: stop.id },
          data: {
            scheduledArrivalAt: stop.scheduledArrivalAt ? new Date(stop.scheduledArrivalAt.getTime() + deltaMs) : null,
            scheduledDepartureAt: stop.scheduledDepartureAt ? new Date(stop.scheduledDepartureAt.getTime() + deltaMs) : null,
          },
        });
      }

      return updated;
    });
  }

  /**
   * Dispatch-readiness checklist (GET /trips/:tripId/readiness). VEHICLE_ASSIGNED/CREW_ASSIGNED
   * are derived straight from the trip's own vehicleId/driverId/conductorId - no duplicated
   * state. VEHICLE_INSPECTION_CLEARED calls fleet and reuses the same hasBlockingExpiredDocuments
   * concept already enforced at vehicle-assignment time (fleet has no separate defect-tracking
   * model yet). Those three are recomputed on every call and written back to the row, UNLESS a
   * human has set the row to NOT_APPLICABLE, which sticks - the only way past a FAILED/PENDING
   * auto item is to resolve the underlying condition (assign the vehicle/crew, clear the
   * vehicle's expired document in fleet) or mark it NOT_APPLICABLE via the PATCH endpoint.
   * MANIFEST_READY/NO_UNRESOLVED_EXCEPTIONS have no automatic check in this release (see
   * createTrip's seed comment) and are manual-only: whatever is stored is returned as-is.
   *
   * Writes are skipped entirely when the trip has zero checklist rows at all (predates this
   * feature) - merely viewing readiness must never backfill rows and pull an old trip under the
   * POST /dispatch-approval gate; only an explicit PATCH /readiness/:item does that.
   */
  async computeReadiness(tenantId: string, tripId: string) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');

    const rows = await this.prisma.dispatchChecklist.findMany({ where: { tripId } });
    const byItem = new Map(rows.map((r) => [r.item, r]));
    const hasChecklist = rows.length > 0;

    const vehicleAssigned = Boolean(trip.vehicleId);
    const crewAssigned = Boolean(trip.driverId && trip.conductorId);

    let vehicleInspection: { status: ChecklistStatus; note: string };
    try {
      const vehicle = await this.peers.getVehicle(tenantId, trip.vehicleId);
      // Additive: a CRITICAL/unresolved VehicleDefect in fleet also fails this item, alongside
      // (not instead of) the pre-existing document-expiry check below.
      const failureReasons: string[] = [];
      if (vehicle.hasBlockingExpiredDocuments) {
        failureReasons.push(`expired documents in fleet (${vehicle.expiredDocumentTypes.join(', ')})`);
      }
      if (vehicle.hasUnresolvedCriticalDefects) {
        failureReasons.push(`unresolved CRITICAL vehicle defect(s) in fleet (${vehicle.criticalDefectDescriptions.join('; ')})`);
      }
      vehicleInspection =
        failureReasons.length > 0
          ? { status: 'FAILED', note: `Vehicle has ${failureReasons.join(' and ')}.` }
          : { status: 'PASSED', note: 'No blocking expired vehicle documents and no unresolved CRITICAL defects in fleet.' };
    } catch {
      vehicleInspection = { status: 'FAILED', note: 'Could not reach fleet to check the assigned vehicle.' };
    }

    const items: ChecklistResult[] = [
      await this.recomputeAutoItem(tripId, 'VEHICLE_ASSIGNED', byItem.get('VEHICLE_ASSIGNED'), hasChecklist, vehicleAssigned
        ? { status: 'PASSED', note: 'Vehicle is assigned to this trip.' }
        : { status: 'PENDING', note: 'No vehicle assigned yet.' }),
      await this.recomputeAutoItem(tripId, 'CREW_ASSIGNED', byItem.get('CREW_ASSIGNED'), hasChecklist, crewAssigned
        ? { status: 'PASSED', note: 'Driver and conductor are both assigned.' }
        : { status: 'PENDING', note: 'Driver and/or conductor not yet assigned.' }),
      await this.recomputeAutoItem(tripId, 'VEHICLE_INSPECTION_CLEARED', byItem.get('VEHICLE_INSPECTION_CLEARED'), hasChecklist, vehicleInspection),
      this.manualItem(tripId, 'MANIFEST_READY', byItem.get('MANIFEST_READY')),
      this.manualItem(tripId, 'NO_UNRESOLVED_EXCEPTIONS', byItem.get('NO_UNRESOLVED_EXCEPTIONS')),
    ];

    const allClear = items.every((i) => i.status === 'PASSED' || i.status === 'NOT_APPLICABLE');
    return { tripId, hasChecklist, allClear, items };
  }

  /** Shared recompute for the three items derived from live trip/fleet state. */
  private async recomputeAutoItem(
    tripId: string,
    item: DispatchChecklistItemValue,
    existing: { status: string; note: string | null; checkedAt: Date | null; checkedByUserId: string | null } | undefined,
    persist: boolean,
    computed: { status: ChecklistStatus; note: string },
  ): Promise<ChecklistResult> {
    // A human-set NOT_APPLICABLE always sticks - it's an explicit "doesn't apply to this trip"
    // call that a background recompute must never silently overwrite.
    if (existing?.status === 'NOT_APPLICABLE') {
      return {
        item,
        status: 'NOT_APPLICABLE',
        note: existing.note,
        checkedAt: existing.checkedAt,
        checkedByUserId: existing.checkedByUserId,
      };
    }

    if (!persist) {
      return { item, status: computed.status, note: computed.note, checkedAt: null, checkedByUserId: null };
    }

    const checkedAt = new Date();
    const row = await this.prisma.dispatchChecklist.upsert({
      where: { tripId_item: { tripId, item } },
      create: { tripId, item, status: computed.status, note: computed.note, checkedAt, checkedByUserId: null },
      update: { status: computed.status, note: computed.note, checkedAt, checkedByUserId: null },
    });
    return { item, status: row.status, note: row.note, checkedAt: row.checkedAt, checkedByUserId: row.checkedByUserId };
  }

  /** MANIFEST_READY/NO_UNRESOLVED_EXCEPTIONS: no automatic check, so never recomputed here -
   * whatever is stored (or the documented PASSED default, for an old trip with no row) stands. */
  private manualItem(
    tripId: string,
    item: DispatchChecklistItemValue,
    existing: { status: string; note: string | null; checkedAt: Date | null; checkedByUserId: string | null } | undefined,
  ): ChecklistResult {
    if (existing) {
      return {
        item,
        status: existing.status as ChecklistStatus,
        note: existing.note,
        checkedAt: existing.checkedAt,
        checkedByUserId: existing.checkedByUserId,
      };
    }
    return {
      item,
      status: 'PASSED',
      note: 'Defaulted to PASSED: no automatic check wired up for this item yet (this trip predates the dispatch-readiness checklist).',
      checkedAt: null,
      checkedByUserId: null,
    };
  }

  /**
   * POST /trips/:tripId/dispatch-approval - dispatcher sign-off. Requires every checklist item
   * PASSED or NOT_APPLICABLE; there is no bypass of a FAILED/PENDING item short of resolving the
   * underlying condition or marking it NOT_APPLICABLE via PATCH /readiness/:item. On success this
   * is what the BOARDING transition gate (see updateStatus) looks for.
   */
  async approveDispatch(tenantId: string, tripId: string, userId: string) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');

    const readiness = await this.computeReadiness(tenantId, tripId);
    const incomplete = readiness.items.filter((i) => i.status !== 'PASSED' && i.status !== 'NOT_APPLICABLE');
    if (incomplete.length > 0) {
      throw new AppError(
        HttpStatus.CONFLICT,
        'checklist_incomplete',
        'Not every dispatch-readiness checklist item has passed yet.',
        { incompleteItems: incomplete.map((i) => ({ item: i.item, status: i.status, note: i.note })) },
      );
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: { tripDispatchApprovedAt: new Date(), tripDispatchApprovedByUserId: userId },
    });
  }

  /**
   * PATCH /trips/:tripId/readiness/:item - ordinary data-correction action: sets one checklist
   * item's status (including NOT_APPLICABLE), always with a note explaining the basis, same as
   * any other audit-logged status change in this codebase. Also how a human records a manual
   * PASSED/FAILED determination for an item with no automatic check (e.g. MANIFEST_READY), or a
   * one-off manual check this release has no model for at all (e.g. a physically-confirmed
   * terminal bay assignment - services/network has no terminal/bay concept to check against, so
   * this item type would simply be used manual-only, the same as any other item here).
   */
  async updateReadinessItem(tenantId: string, tripId: string, itemRaw: string, userId: string, dto: UpdateReadinessItemDto) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');

    if (!(DISPATCH_CHECKLIST_ITEMS as readonly string[]).includes(itemRaw)) {
      throw badRequest('invalid_item', `Unknown checklist item: ${itemRaw}`);
    }
    const item = itemRaw as DispatchChecklistItemValue;

    return this.prisma.dispatchChecklist.upsert({
      where: { tripId_item: { tripId, item } },
      create: { tripId, item, status: dto.status, note: dto.note, checkedAt: new Date(), checkedByUserId: userId },
      update: { status: dto.status, note: dto.note, checkedAt: new Date(), checkedByUserId: userId },
    });
  }
}
