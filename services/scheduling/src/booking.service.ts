import { Injectable } from '@nestjs/common';
import { badRequest, conflict, emitEvent, notFound } from '@busos/common';
import { Prisma } from './generated/prisma/client.js';

import { env } from './config.js';
import { PrismaService } from './prisma.service.js';
import { generatePnr } from './pnr.js';
import type { ConfirmBookingDto, HoldSeatsDto } from './booking.dto.js';

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) {}

  private async loadTripForBooking(tenantId: string, tripId: string) {
    const trip = await this.prisma.trip.findFirst({
      where: { id: tripId, tenantId },
      include: { tripStops: { orderBy: { sequence: 'asc' } }, seatLocks: true },
    });
    if (!trip) throw notFound('Trip');
    if (trip.status === 'CANCELLED' || trip.status === 'COMPLETED') {
      throw badRequest('trip_closed', `This trip is ${trip.status.toLowerCase()} and no longer takes bookings.`);
    }
    return trip;
  }

  private resolveSequence(trip: Awaited<ReturnType<BookingService['loadTripForBooking']>>, stopId: string): number {
    const stop = trip.tripStops.find((s) => s.stopId === stopId);
    if (!stop) throw badRequest('stop_not_on_route', `Stop ${stopId} is not on this trip's route.`);
    return stop.sequence;
  }

  async getAvailability(tenantId: string, tripId: string, fromStopId: string, toStopId: string) {
    const trip = await this.loadTripForBooking(tenantId, tripId);
    const fromSequence = this.resolveSequence(trip, fromStopId);
    const toSequence = this.resolveSequence(trip, toStopId);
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

    return trip.seatLocks
      .slice()
      .sort((a, b) => a.seatNumber.localeCompare(b.seatNumber, undefined, { numeric: true }))
      .map((seat) => ({
        seatId: seat.seatId,
        seatNumber: seat.seatNumber,
        type: seat.type,
        available: !bookedSeatIds.has(seat.seatId),
      }));
  }

  /**
   * Locks each seat's single `SeatLock` row (one per trip+seat) before
   * checking for an overlapping segment booking, so two concurrent holds for
   * the same seat always serialize — one wins the row lock and commits or
   * rolls back before the other's overlap check runs.
   */
  async holdSeats(tenantId: string, tripId: string, dto: HoldSeatsDto, createdByUserId: string, branchId: string | null) {
    const trip = await this.loadTripForBooking(tenantId, tripId);
    const fromSequence = this.resolveSequence(trip, dto.fromStopId);
    const toSequence = this.resolveSequence(trip, dto.toStopId);
    if (fromSequence >= toSequence) {
      throw badRequest('invalid_segment', 'fromStopId must come before toStopId on the route.');
    }

    const seatsById = new Map(trip.seatLocks.map((seat) => [seat.seatId, seat]));
    for (const seatId of dto.seatIds) {
      if (!seatsById.has(seatId)) throw badRequest('seat_not_on_vehicle', `Seat ${seatId} does not belong to this trip's vehicle.`);
    }

    const holdMinutes = dto.holdMinutes ?? env.DEFAULT_HOLD_MINUTES;
    const holdExpiresAt = new Date(Date.now() + holdMinutes * 60_000);
    const fareCentsPerSeat = trip.basePriceCents;

    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          tenantId,
          tripId,
          branchId: branchId ?? undefined,
          brokerId: dto.brokerId,
          pnr: generatePnr(),
          channel: dto.channel,
          status: 'PENDING',
          passengerName: dto.passengerName ?? 'Walk-in passenger',
          passengerPhone: dto.passengerPhone,
          totalAmountCents: fareCentsPerSeat * dto.seatIds.length,
          createdByUserId,
        },
      });

      const seatBookings = [];
      for (const seatId of dto.seatIds) {
        await tx.$queryRaw`SELECT id FROM "seat_locks" WHERE "trip_id" = ${tripId}::uuid AND "seat_id" = ${seatId}::uuid FOR UPDATE`;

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
            bookingId: booking.id,
          },
        });
        seatBookings.push(seatBooking);
      }

      return { ...booking, seatBookings, holdExpiresAt };
    });
  }

  async confirmBooking(tenantId: string, bookingId: string, dto: ConfirmBookingDto) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, tenantId },
      include: { seatBookings: true, trip: true },
    });
    if (!booking) throw notFound('Booking');
    if (booking.status !== 'PENDING') throw badRequest('already_finalized', `Booking is already ${booking.status.toLowerCase()}.`);

    const now = new Date();
    const expired = booking.seatBookings.some((sb) => sb.status === 'HELD' && sb.holdExpiresAt && sb.holdExpiresAt < now);
    if (expired) throw conflict('hold_expired', 'The seat hold expired — please reselect seats.');

    const seatNumberByTripSeat = new Map(
      (await this.prisma.seatLock.findMany({ where: { tripId: booking.tripId } })).map((s) => [s.seatId, s.seatNumber]),
    );

    const amountCents = dto.amountCentsOverride ?? booking.totalAmountCents;
    const farePerSeat = Math.round(amountCents / booking.seatBookings.length);

    return this.prisma.$transaction(async (tx) => {
      let lastTicket: { id: string; seatNumber: string } | null = null;
      for (const seatBooking of booking.seatBookings) {
        await tx.seatBooking.update({ where: { id: seatBooking.id }, data: { status: 'CONFIRMED' } });
        const seatNumber = seatNumberByTripSeat.get(seatBooking.seatId) ?? seatBooking.seatId;
        const ticket = await tx.ticket.create({
          data: {
            bookingId: booking.id,
            seatBookingId: seatBooking.id,
            passengerName: dto.passengerName,
            seatNumber,
            fareAmountCents: farePerSeat,
            status: 'ISSUED',
          },
        });
        lastTicket = { id: ticket.id, seatNumber };
      }

      const updatedBooking = await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: 'CONFIRMED',
          passengerName: dto.passengerName,
          passengerPhone: dto.passengerPhone ?? booking.passengerPhone,
          totalAmountCents: amountCents,
        },
      });

      const payment = await tx.payment.create({
        data: {
          bookingId: booking.id,
          amountCents,
          method: dto.paymentMethod,
          status: 'CAPTURED',
          reference: dto.paymentReference,
          capturedAt: new Date(),
        },
      });

      if (lastTicket) {
        await emitEvent(tx, 'scheduling-service', 'ticket.issued', booking.id, {
          tenantId,
          bookingId: booking.id,
          tripId: booking.tripId,
          ticketId: lastTicket.id,
          pnr: updatedBooking.pnr,
          passengerName: dto.passengerName,
          passengerPhone: dto.passengerPhone ?? booking.passengerPhone,
          seatNumber: lastTicket.seatNumber,
        });
      }

      const tickets = await tx.ticket.findMany({ where: { bookingId: booking.id } });
      return { booking: updatedBooking, payment, tickets };
    });
  }

  async cancelBooking(tenantId: string, bookingId: string, reason?: string) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, tenantId } });
    if (!booking) throw notFound('Booking');
    if (booking.status === 'CANCELLED') return booking;

    return this.prisma.$transaction(async (tx) => {
      await tx.seatBooking.updateMany({
        where: { bookingId: booking.id, status: { not: 'CANCELLED' } },
        data: { status: 'CANCELLED' },
      });
      await tx.ticket.updateMany({ where: { bookingId: booking.id }, data: { status: 'CANCELLED' } });
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: { status: 'CANCELLED', cancellationNote: reason },
      });
      await emitEvent(tx, 'scheduling-service', 'booking.cancelled', booking.id, {
        tenantId,
        bookingId: booking.id,
        tripId: booking.tripId,
        passengerPhone: booking.passengerPhone,
        reason: reason ?? null,
      });
      return updated;
    });
  }

  async getBooking(tenantId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, tenantId },
      include: { seatBookings: true, tickets: true, payments: true, trip: true },
    });
    if (!booking) throw notFound('Booking');
    return booking;
  }

  listBookings(tenantId: string, filters: { tripId?: string; pnr?: string }) {
    const where: Prisma.BookingWhereInput = { tenantId };
    if (filters.tripId) where.tripId = filters.tripId;
    if (filters.pnr) where.pnr = filters.pnr.toUpperCase();
    return this.prisma.booking.findMany({ where, include: { tickets: true }, orderBy: { createdAt: 'desc' } });
  }

  /** Internal, read-only payment records for finance's cash-reconciliation (branch cash window) or trip settlement. */
  async listPaymentsForReconciliation(
    tenantId: string,
    filters: { branchId?: string; tripId?: string; from?: string; to?: string; method?: string },
  ) {
    const payments = await this.prisma.payment.findMany({
      where: {
        status: 'CAPTURED',
        ...(filters.from || filters.to
          ? { capturedAt: { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) } }
          : {}),
        ...(filters.method ? { method: filters.method as never } : {}),
        booking: {
          tenantId,
          ...(filters.branchId ? { branchId: filters.branchId } : {}),
          ...(filters.tripId ? { tripId: filters.tripId } : {}),
        },
      },
      include: { booking: { select: { branchId: true } } },
    });
    return payments.map((p) => ({
      bookingId: p.bookingId,
      branchId: p.booking.branchId,
      amountCents: p.amountCents,
      method: p.method,
      status: p.status,
      capturedAt: p.capturedAt?.toISOString() ?? null,
    }));
  }

  /** The conductor's boarding list for a trip: every issued ticket, sorted by seat. */
  async getManifest(tenantId: string, tripId: string) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId } });
    if (!trip) throw notFound('Trip');

    const tickets = await this.prisma.ticket.findMany({
      where: { booking: { tripId, tenantId }, status: { in: ['ISSUED', 'BOARDED'] } },
      include: { booking: { select: { pnr: true, passengerPhone: true } } },
      orderBy: { seatNumber: 'asc' },
    });

    return tickets.map((t) => ({
      ticketId: t.id,
      pnr: t.booking.pnr,
      seatNumber: t.seatNumber,
      passengerName: t.passengerName,
      passengerPhone: t.booking.passengerPhone,
      status: t.status,
    }));
  }

  async boardTicket(tenantId: string, tripId: string, ticketId: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, booking: { tripId, tenantId } },
    });
    if (!ticket) throw notFound('Ticket');
    if (ticket.status === 'CANCELLED') throw badRequest('ticket_cancelled', 'This ticket was cancelled.');
    if (ticket.status === 'BOARDED') return ticket;
    return this.prisma.ticket.update({ where: { id: ticketId }, data: { status: 'BOARDED' } });
  }

  /** Confirmed seats / total seats for a trip — a quick occupancy report for dispatch. */
  async getOccupancy(tenantId: string, tripId: string) {
    const trip = await this.prisma.trip.findFirst({ where: { id: tripId, tenantId }, include: { seatLocks: true } });
    if (!trip) throw notFound('Trip');

    const confirmedSeats = await this.prisma.seatBooking.count({ where: { tripId, status: 'CONFIRMED' } });
    const totalSeats = trip.seatLocks.length;
    return {
      tripId,
      totalSeats,
      confirmedSeats,
      occupancyRate: totalSeats > 0 ? Math.round((confirmedSeats / totalSeats) * 1000) / 1000 : 0,
    };
  }
}
