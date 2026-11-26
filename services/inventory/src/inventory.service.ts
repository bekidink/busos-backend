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
}
