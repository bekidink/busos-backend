import { Injectable } from '@nestjs/common';
import { badRequest, conflict, notFound } from '@busos/common';
import type { InternalTripSeatSnapshot } from '@busos/contracts';

import { env } from './config.js';
import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type { HoldSeatsDto } from './inventory.dto.js';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  /** Lazily mirrors a trip's seats from scheduling the first time it's touched; cheap to repeat. */
  private async ensureSnapshot(tenantId: string, tripId: string): Promise<InternalTripSeatSnapshot> {
    const snapshot = await this.peers.getTripSeatSnapshot(tenantId, tripId);
    await this.prisma.$transaction(
      snapshot.seats.map((seat) =>
        this.prisma.tripSeat.upsert({
          where: { tripId_seatId: { tripId, seatId: seat.id } },
          update: {},
          create: { tripId, seatId: seat.id, seatNumber: seat.seatNumber, type: seat.type },
        }),
      ),
    );
    return snapshot;
  }

  private resolveSequence(snapshot: InternalTripSeatSnapshot, stopId: string): number {
    const stop = snapshot.tripStops.find((s) => s.stopId === stopId);
    if (!stop) throw badRequest('stop_not_on_route', `Stop ${stopId} is not on this trip's route.`);
    return stop.sequence;
  }

  async getAvailability(tenantId: string, tripId: string, fromStopId: string, toStopId: string) {
    const snapshot = await this.ensureSnapshot(tenantId, tripId);
    const fromSequence = this.resolveSequence(snapshot, fromStopId);
    const toSequence = this.resolveSequence(snapshot, toStopId);
    if (fromSequence >= toSequence) {
      throw badRequest('invalid_segment', 'fromStopId must come before toStopId on the route.');
    }

    const overlapping = await this.prisma.seatBooking.findMany({
      where: {
        tripId,
        fromStopSequence: { lt: toSequence },
        toStopSequence: { gt: fromSequence },
        OR: [{ status: 'CONFIRMED' }, { status: 'HELD', holdExpiresAt: { gt: new Date() } }],
      },
      select: { seatId: true },
    });
    const bookedSeatIds = new Set(overlapping.map((o) => o.seatId));

    return snapshot.seats
      .slice()
      .sort((a, b) => a.seatNumber.localeCompare(b.seatNumber, undefined, { numeric: true }))
      .map((seat) => ({
        seatId: seat.id,
        seatNumber: seat.seatNumber,
        type: seat.type,
        available: !bookedSeatIds.has(seat.id),
      }));
  }

  /**
   * Locks each seat's single `TripSeat` row (one per trip+seat) before
   * checking for an overlapping segment booking, so two concurrent holds for
   * the same seat always serialize - one wins the row lock and commits or
   * rolls back before the other's overlap check runs. This is the whole
   * seat-integrity guarantee the PRD calls the core invariant.
   */
  async holdSeats(tenantId: string, tripId: string, dto: HoldSeatsDto) {
    const snapshot = await this.ensureSnapshot(tenantId, tripId);
    const fromSequence = this.resolveSequence(snapshot, dto.fromStopId);
    const toSequence = this.resolveSequence(snapshot, dto.toStopId);
    if (fromSequence >= toSequence) {
      throw badRequest('invalid_segment', 'fromStopId must come before toStopId on the route.');
    }

    const seatsById = new Map(snapshot.seats.map((seat) => [seat.id, seat]));
    for (const seatId of dto.seatIds) {
      if (!seatsById.has(seatId)) throw badRequest('seat_not_on_vehicle', `Seat ${seatId} does not belong to this trip's vehicle.`);
    }

    const holdMinutes = dto.holdMinutes ?? env.DEFAULT_HOLD_MINUTES;
    const holdExpiresAt = new Date(Date.now() + holdMinutes * 60_000);

    return this.prisma.$transaction(async (tx) => {
      const seatBookings = [];
      for (const seatId of dto.seatIds) {
        await tx.$queryRaw`SELECT id FROM "trip_seats" WHERE "trip_id" = ${tripId}::uuid AND "seat_id" = ${seatId}::uuid FOR UPDATE`;

        const overlap = await tx.seatBooking.findFirst({
          where: {
            tripId,
            seatId,
            fromStopSequence: { lt: toSequence },
            toStopSequence: { gt: fromSequence },
            OR: [{ status: 'CONFIRMED' }, { status: 'HELD', holdExpiresAt: { gt: new Date() } }],
          },
        });
        if (overlap) {
          const seat = seatsById.get(seatId)!;
          throw conflict('seat_unavailable', `Seat ${seat.seatNumber} is no longer available for this segment.`);
        }

        const seatBooking = await tx.seatBooking.create({
          data: {
            tripId,
            seatId,
            fromStopSequence: fromSequence,
            toStopSequence: toSequence,
            status: 'HELD',
            holdExpiresAt,
            bookingId: dto.bookingId,
          },
        });
        seatBookings.push({ ...seatBooking, seatNumber: seatsById.get(seatId)!.seatNumber });
      }

      return { seatBookings, holdExpiresAt };
    });
  }

  async confirmSeatBookings(bookingId: string) {
    const bookings = await this.prisma.seatBooking.findMany({ where: { bookingId } });
    if (bookings.length === 0) throw notFound('Seat holds for this booking');

    const now = new Date();
    const expired = bookings.some((b) => b.status === 'HELD' && b.holdExpiresAt && b.holdExpiresAt < now);
    if (expired) throw conflict('hold_expired', 'The seat hold expired - please reselect seats.');

    await this.prisma.seatBooking.updateMany({ where: { bookingId }, data: { status: 'CONFIRMED' } });
    const confirmed = await this.prisma.seatBooking.findMany({ where: { bookingId } });
    const seats = await this.prisma.tripSeat.findMany({
      where: { tripId: confirmed[0]!.tripId, seatId: { in: confirmed.map((c) => c.seatId) } },
    });
    const seatNumberBySeatId = new Map(seats.map((s) => [s.seatId, s.seatNumber]));
    return confirmed.map((c) => ({ ...c, seatNumber: seatNumberBySeatId.get(c.seatId) ?? c.seatId }));
  }

  async releaseSeatBookings(bookingId: string) {
    await this.prisma.seatBooking.updateMany({
      where: { bookingId, status: { not: 'CANCELLED' } },
      data: { status: 'CANCELLED' },
    });
    return { ok: true };
  }

  /**
   * Admin read view of a trip's seat state. `ensureSnapshot` doubles as the
   * tenant check here - SeatBooking/TripSeat carry no tenantId of their own,
   * so fetching the snapshot from Scheduling with this tenantId is what makes
   * a cross-tenant tripId 404 instead of leaking another tenant's holds.
   * Two rows can exist for the same seat on non-overlapping segments, so this
   * returns one row per active (non-cancelled) SeatBooking, not one per seat.
   */
  async getTripInventory(tenantId: string, tripId: string) {
    const snapshot = await this.ensureSnapshot(tenantId, tripId);
    const seatNumberById = new Map(snapshot.seats.map((seat) => [seat.id, seat.seatNumber]));
    const bookings = await this.prisma.seatBooking.findMany({
      where: { tripId, status: { not: 'CANCELLED' } },
      orderBy: { createdAt: 'asc' },
    });
    const now = new Date();
    return bookings.map((b) => ({
      seatId: b.seatId,
      seatNumber: seatNumberById.get(b.seatId) ?? b.seatId,
      status: b.status,
      fromStopSequence: b.fromStopSequence,
      toStopSequence: b.toStopSequence,
      holdExpiresAt: b.holdExpiresAt,
      bookingId: b.bookingId,
      expired: b.status === 'HELD' && !!b.holdExpiresAt && b.holdExpiresAt < now,
    }));
  }

  /**
   * Force-releases a stuck hold. Only ever touches holds that are both
   * HELD (never CONFIRMED - a paid booking is never touched here) and
   * already past `holdExpiresAt`, so this can't cancel a live in-progress
   * checkout; it only cleans up holds whose own expiry already passed but
   * that are still sitting as HELD for whatever reason. Reuses
   * `releaseSeatBookings` (the same method Booking's internal release path
   * uses) rather than duplicating the cancellation logic, which also means
   * the whole booking's hold group is released together, not just one seat -
   * seats in the same hold share one expiry and one quote, so there's no
   * correct way to release only part of a group.
   */
  async releaseStuckHold(tenantId: string, tripId: string, seatId: string) {
    await this.ensureSnapshot(tenantId, tripId);
    const now = new Date();
    const stuck = await this.prisma.seatBooking.findFirst({
      where: { tripId, seatId, status: 'HELD', holdExpiresAt: { lt: now } },
      orderBy: { createdAt: 'desc' },
    });
    if (!stuck) {
      throw badRequest('not_releasable', 'This seat has no expired hold to release - only expired HELD seats can be force-released.');
    }
    if (!stuck.bookingId) {
      throw badRequest('not_releasable', 'This hold has no associated booking to release.');
    }
    return this.releaseSeatBookings(stuck.bookingId);
  }
}
