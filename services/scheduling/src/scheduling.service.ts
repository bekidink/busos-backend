import { Injectable } from '@nestjs/common';
import { badRequest, emitEvent, formatEthiopian, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type { AssignCrewDto, CreateScheduleDto, CreateTripDto, GenerateTripsDto } from './scheduling.dto.js';

type TripStatus = 'SCHEDULED' | 'BOARDING' | 'DEPARTED' | 'COMPLETED' | 'CANCELLED';

const TRIP_TRANSITIONS: Record<TripStatus, TripStatus[]> = {
  SCHEDULED: ['BOARDING', 'CANCELLED'],
  BOARDING: ['DEPARTED', 'CANCELLED'],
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

      return trip;
    });
  }

  async listTrips(tenantId: string, filters: { routeId?: string; date?: string }) {
    const where: Record<string, unknown> = { tenantId };
    if (filters.routeId) where.routeId = filters.routeId;
    if (filters.date) {
      const start = new Date(filters.date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      where.departureAt = { gte: start, lt: end };
    }
    const trips = await this.prisma.trip.findMany({ where, orderBy: { departureAt: 'asc' } });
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
    return { id: trip.id, tenantId: trip.tenantId, status: trip.status, basePriceCents: trip.basePriceCents, currency: trip.currency };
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

  /** Dispatch: assigns the driver and/or conductor for a trip, after confirming each exists in fleet. */
  async assignCrew(tenantId: string, tripId: string, dto: AssignCrewDto) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');
    if (!dto.driverId && !dto.conductorId) {
      throw badRequest('crew_required', 'Provide at least a driverId or a conductorId.');
    }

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
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: { driverId: dto.driverId, conductorId: dto.conductorId },
    });
  }

  async updateStatus(tenantId: string, tripId: string, status: TripStatus) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');

    const allowed = TRIP_TRANSITIONS[trip.status as TripStatus];
    if (!allowed.includes(status)) {
      throw badRequest('invalid_transition', `Cannot move a trip from ${trip.status} to ${status}.`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.trip.update({ where: { id: tripId }, data: { status } });
      if (status === 'DEPARTED') {
        await emitEvent(tx, 'scheduling-service', 'trip.departed', tripId, { tenantId, tripId });
      } else if (status === 'COMPLETED') {
        await emitEvent(tx, 'scheduling-service', 'trip.completed', tripId, { tenantId, tripId });
      }
      return updated;
    });
  }
}
