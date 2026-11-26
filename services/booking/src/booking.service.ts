import { Injectable, Logger } from '@nestjs/common';
import { badRequest, conflict, emitEvent, notFound, rethrowInternalError } from '@busos/common';
import { Prisma } from './generated/prisma/client.js';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { generatePnr } from './pnr.js';
import type { CancelBookingDto, ConfirmBookingDto, HoldSeatsDto } from './booking.dto.js';

@Injectable()
export class BookingService {
  private readonly logger = new Logger('BookingService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  /**
   * Step 1 of the saga (PRD 18.3): validate the trip, then hold seats in
   * Inventory. If Inventory refuses (seat taken, hold expired elsewhere),
   * the just-created PENDING booking is deleted so nothing orphaned remains.
   */
  async holdSeats(tenantId: string, tripId: string, dto: HoldSeatsDto, createdByUserId: string, branchId: string | null) {
    const trip = await this.peers.getTripSummary(tenantId, tripId);
    if (trip.status === 'CANCELLED' || trip.status === 'COMPLETED') {
      throw badRequest('trip_closed', `This trip is ${trip.status.toLowerCase()} and no longer takes bookings.`);
    }

    const booking = await this.prisma.booking.create({
      data: {
        tenantId,
        tripId,
        branchId: branchId ?? undefined,
        brokerId: dto.brokerId,
        agentId: dto.agentId,
        pnr: generatePnr(),
        channel: dto.channel,
        status: 'PENDING',
        passengerName: dto.passengerName ?? 'Walk-in passenger',
        passengerPhone: dto.passengerPhone,
        totalAmountCents: trip.basePriceCents * dto.seatIds.length,
        currency: trip.currency,
        createdByUserId,
      },
    });

    try {
      const hold = await this.peers.holdSeats(tenantId, tripId, {
        fromStopId: dto.fromStopId,
        toStopId: dto.toStopId,
        seatIds: dto.seatIds,
        bookingId: booking.id,
        holdMinutes: dto.holdMinutes,
      });
      return { ...booking, seatBookings: hold.seatBookings, holdExpiresAt: hold.holdExpiresAt };
    } catch (error) {
      await this.prisma.booking.delete({ where: { id: booking.id } }).catch(() => undefined);
      rethrowInternalError(error);
    }
  }

  /**
   * Steps 2-5 of the saga: capture payment, then confirm the seat holds and
   * issue tickets. If Inventory can't confirm (hold expired), the payment is
   * refunded so no money is taken for seats that were never secured.
   */
  async confirmBooking(tenantId: string, bookingId: string, dto: ConfirmBookingDto) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, tenantId } });
    if (!booking) throw notFound('Booking');
    if (booking.status !== 'PENDING') throw badRequest('already_finalized', `Booking is already ${booking.status.toLowerCase()}.`);

    const amountCents = dto.amountCentsOverride ?? booking.totalAmountCents;

    const payment = await this.peers.createPayment({
      tenantId,
      bookingId: booking.id,
      tripId: booking.tripId,
      branchId: booking.branchId ?? undefined,
      amountCents,
      method: dto.paymentMethod,
      reference: dto.paymentReference,
    });

    let confirmedSeats;
    try {
      confirmedSeats = await this.peers.confirmSeatBookings(booking.id);
    } catch (error) {
      await this.peers.refundPayment(payment.id, 'seat hold expired before confirmation').catch((refundError) => {
        this.logger.error(`Failed to refund payment ${payment.id} after seat confirmation failure: ${refundError}`);
      });
      throw conflict('hold_expired', 'The seat hold expired - please reselect seats. Payment has been reversed.');
    }

    const farePerSeat = Math.round(amountCents / confirmedSeats.length);

    return this.prisma.$transaction(async (tx) => {
      const tickets = [];
      for (const seat of confirmedSeats) {
        const ticket = await tx.ticket.create({
          data: {
            bookingId: booking.id,
            seatBookingId: seat.id,
            passengerName: dto.passengerName,
            seatNumber: seat.seatNumber,
            fareAmountCents: farePerSeat,
            status: 'ISSUED',
          },
        });
        tickets.push(ticket);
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

      for (const ticket of tickets) {
        await emitEvent(tx, 'booking-service', 'ticket.issued', ticket.id, {
          tenantId,
          bookingId: booking.id,
          tripId: booking.tripId,
          ticketId: ticket.id,
          pnr: updatedBooking.pnr,
          passengerName: ticket.passengerName,
          passengerPhone: dto.passengerPhone ?? booking.passengerPhone,
          seatNumber: ticket.seatNumber,
        });
      }

      return { booking: updatedBooking, payment, tickets };
    });
  }

  async cancelBooking(tenantId: string, bookingId: string, dto: CancelBookingDto) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, tenantId } });
    if (!booking) throw notFound('Booking');
    if (booking.status === 'CANCELLED') return booking;

    await this.peers.releaseSeatBookings(booking.id);

    if (booking.status === 'CONFIRMED') {
      const payments = await this.peers.listPaymentsForBooking(booking.id);
      for (const payment of payments.filter((p) => p.status === 'CAPTURED')) {
        await this.peers.refundPayment(payment.id, dto.reason ?? 'booking cancelled').catch((error) => {
          this.logger.error(`Failed to refund payment ${payment.id} for cancelled booking ${booking.id}: ${error}`);
        });
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.ticket.updateMany({ where: { bookingId: booking.id }, data: { status: 'CANCELLED' } });
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: { status: 'CANCELLED', cancellationNote: dto.reason },
      });
      await emitEvent(tx, 'booking-service', 'booking.cancelled', booking.id, {
        tenantId,
        bookingId: booking.id,
        tripId: booking.tripId,
        passengerPhone: booking.passengerPhone,
        reason: dto.reason ?? null,
      });
      return updated;
    });
  }

  async getBooking(tenantId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, tenantId }, include: { tickets: true } });
    if (!booking) throw notFound('Booking');
    const payments = await this.peers.listPaymentsForBooking(bookingId).catch(() => []);
    return { ...booking, payments };
  }

  listBookings(tenantId: string, filters: { tripId?: string; pnr?: string }) {
    const where: Prisma.BookingWhereInput = { tenantId };
    if (filters.tripId) where.tripId = filters.tripId;
    if (filters.pnr) where.pnr = filters.pnr.toUpperCase();
    return this.prisma.booking.findMany({ where, include: { tickets: true }, orderBy: { createdAt: 'desc' } });
  }

  /** The conductor's boarding list for a trip: every issued ticket, sorted by seat. */
  async getManifest(tenantId: string, tripId: string) {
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

  async boardTicket(tenantId: string, ticketId: string) {
    const ticket = await this.prisma.ticket.findFirst({ where: { id: ticketId, booking: { tenantId } } });
    if (!ticket) throw notFound('Ticket');
    if (ticket.status === 'CANCELLED') throw badRequest('ticket_cancelled', 'This ticket was cancelled.');
    if (ticket.status === 'BOARDED') return ticket;
    return this.prisma.ticket.update({ where: { id: ticketId }, data: { status: 'BOARDED' } });
  }

  async getOccupancy(tenantId: string, tripId: string) {
    const confirmedSeats = await this.prisma.ticket.count({
      where: { status: { in: ['ISSUED', 'BOARDED'] }, booking: { tripId, tenantId, status: 'CONFIRMED' } },
    });
    const totalSeats = await this.peers.getTripSeatCount(tenantId, tripId);
    return { tripId, totalSeats, confirmedSeats, occupancyRate: totalSeats > 0 ? Math.round((confirmedSeats / totalSeats) * 1000) / 1000 : 0 };
  }

  /** Internal, read-only for sales-channels to compute a broker/agent's commission ledger. */
  listConfirmedBookingsFor(tenantId: string, filters: { brokerId?: string; agentId?: string; from?: string; to?: string }) {
    return this.prisma.booking.findMany({
      where: {
        tenantId,
        status: 'CONFIRMED',
        ...(filters.brokerId ? { brokerId: filters.brokerId } : {}),
        ...(filters.agentId ? { agentId: filters.agentId } : {}),
        ...(filters.from || filters.to
          ? { createdAt: { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) } }
          : {}),
      },
      select: { id: true, pnr: true, totalAmountCents: true, createdAt: true },
    });
  }
}
