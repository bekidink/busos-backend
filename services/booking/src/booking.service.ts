import { randomUUID } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import { badRequest, conflict, emitEvent, notFound, rethrowInternalError } from '@busos/common';
import { Prisma } from './generated/prisma/client.js';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { generatePnr } from './pnr.js';
import type {
  CancelBookingDto,
  CancellationPolicyTierDto,
  ConfirmBookingDto,
  HoldSeatsDto,
  ListReviewsQueryDto,
  ManualRefundDto,
  ModerateReviewDto,
  RefundBearerValue,
  SetCancellationPolicyDto,
  SubmitReviewDto,
} from './booking.dto.js';

/** Used when a tenant hasn't set its own policy yet: 100% refund 24h+ out, 50% 2-24h out, none inside 2h. */
const DEFAULT_CANCELLATION_TIERS: CancellationPolicyTierDto[] = [
  { hoursBeforeDeparture: 24, refundPercentBps: 10_000 },
  { hoursBeforeDeparture: 2, refundPercentBps: 5_000 },
  { hoursBeforeDeparture: 0, refundPercentBps: 0 },
];

/**
 * Four-eyes approval gate (PRD-style financial control, same concept as procurement's own
 * inline requisition/PO sign-off): a manual/goodwill refund at or above this amount can't take
 * effect until someone OTHER than the requester approves it via services/approvals - see
 * manualRefund/syncRefundApprovalStatus below. Hardcoded for now (500 ETB in cents); a natural
 * next step would be making this tenant-configurable (e.g. alongside CancellationPolicy), but
 * that's out of scope here.
 */
const REFUND_APPROVAL_THRESHOLD_CENTS = 50_000;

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
  async holdSeats(tenantId: string, tripId: string, dto: HoldSeatsDto, createdByUserId: string | null, branchId: string | null) {
    const trip = await this.peers.getTripSummary(tenantId, tripId);
    if (trip.status === 'CANCELLED' || trip.status === 'COMPLETED') {
      throw badRequest('trip_closed', `This trip is ${trip.status.toLowerCase()} and no longer takes bookings.`);
    }

    const quote = await this.peers.getQuote(tenantId, {
      routeId: trip.routeId,
      fromStopId: dto.fromStopId,
      toStopId: dto.toStopId,
      seatCount: dto.seatIds.length,
      fallbackFareCentsPerSeat: trip.basePriceCents,
      promoCode: dto.promoCode,
    });

    const booking = await this.prisma.booking.create({
      data: {
        tenantId,
        tripId,
        branchId: branchId ?? undefined,
        brokerId: dto.brokerId,
        agentId: dto.agentId,
        promoCode: dto.promoCode,
        pnr: generatePnr(),
        channel: dto.channel,
        status: 'PENDING',
        passengerName: dto.passengerName ?? 'Walk-in passenger',
        passengerPhone: dto.passengerPhone,
        totalAmountCents: quote.amountCents,
        currency: quote.currency,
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

      // Fire-and-forget usage metering: never let a metering failure affect a booking that
      // already succeeded. See PeersService.callPlatformBilling.
      this.peers.callPlatformBilling(tenantId, 'bookings_per_month', 1).catch((error) => {
        this.logger.error(`Failed to report bookings_per_month usage for tenant ${tenantId}: ${error}`);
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
            checkInCode: generatePnr(),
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

  /** Returns the tenant's saved policy, or the hardcoded default if none has been set yet. */
  async getCancellationPolicy(tenantId: string) {
    const saved = await this.prisma.cancellationPolicy.findUnique({ where: { tenantId } });
    return { tenantId, tiers: (saved?.tiers as unknown as CancellationPolicyTierDto[]) ?? DEFAULT_CANCELLATION_TIERS };
  }

  async setCancellationPolicy(tenantId: string, dto: SetCancellationPolicyDto) {
    const tiers = [...dto.tiers].sort((a, b) => b.hoursBeforeDeparture - a.hoursBeforeDeparture);
    for (let i = 1; i < tiers.length; i++) {
      const current = tiers[i];
      const previous = tiers[i - 1];
      if (current && previous && current.hoursBeforeDeparture >= previous.hoursBeforeDeparture) {
        throw badRequest('invalid_tiers', 'Tiers must have strictly decreasing hoursBeforeDeparture values.');
      }
    }
    const saved = await this.prisma.cancellationPolicy.upsert({
      where: { tenantId },
      create: { tenantId, tiers: tiers as unknown as Prisma.InputJsonValue },
      update: { tiers: tiers as unknown as Prisma.InputJsonValue },
    });
    return { tenantId: saved.tenantId, tiers: saved.tiers as unknown as CancellationPolicyTierDto[] };
  }

  /** First tier (sorted descending) the booking still qualifies for, given hours left until departure. */
  private resolveRefundPercentBps(tiers: CancellationPolicyTierDto[], hoursUntilDeparture: number): number {
    const sorted = [...tiers].sort((a, b) => b.hoursBeforeDeparture - a.hoursBeforeDeparture);
    const match = sorted.find((tier) => hoursUntilDeparture >= tier.hoursBeforeDeparture);
    return match?.refundPercentBps ?? 0;
  }

  async cancelBooking(tenantId: string, bookingId: string, dto: CancelBookingDto, createdByUserId: string | null = null) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, tenantId } });
    if (!booking) throw notFound('Booking');
    if (booking.status === 'CANCELLED') return booking;

    await this.peers.releaseSeatBookings(booking.id);

    let refundNote: string | null = null;
    // A policy-driven refund reduces what the tenant/operator would have earned from this trip
    // (it's their configured cancellation-policy tiers being honored), so TENANT bears it by
    // default - distinct from manualRefund's PLATFORM default below. The caller (OWNER/ADMIN/
    // CASHIER) can override via dto.bearer, e.g. to attribute it to PLATFORM as a goodwill
    // gesture layered on top of the policy, or CUSTOMER if some portion is itself a forfeited fee.
    const bearer: RefundBearerValue = dto.bearer ?? 'TENANT';
    if (booking.status === 'CONFIRMED') {
      // NOTE (scope limitation, documented rather than worked around): scheduling's internal trip
      // summary (peers.getTripSummary) doesn't currently expose departureAt - only
      // id/tenantId/routeId/status/basePriceCents/currency (see services/scheduling/src/scheduling.service.ts
      // getTripSummary()). Adding that one field there would make this fully time-accurate; until then,
      // when departure timing can't be determined we fall back to the policy's most generous tier (i.e.
      // today's unchanged "always full refund" behavior) rather than guess and under-refund someone.
      let hoursUntilDeparture = Number.POSITIVE_INFINITY;
      try {
        const trip = (await this.peers.getTripSummary(tenantId, booking.tripId)) as { departureAt?: string };
        if (trip.departureAt) {
          hoursUntilDeparture = (new Date(trip.departureAt).getTime() - Date.now()) / (1000 * 60 * 60);
        }
      } catch {
        // getTripSummary already logs/handles its own failures; fall through with the infinite default.
      }

      const policy = await this.getCancellationPolicy(tenantId);
      const refundPercentBps = this.resolveRefundPercentBps(policy.tiers, hoursUntilDeparture);

      const payments = await this.peers.listPaymentsForBooking(booking.id);
      for (const payment of payments.filter((p) => p.status === 'CAPTURED')) {
        if (refundPercentBps >= 10_000) {
          await this.peers.refundPayment(payment.id, dto.reason ?? 'booking cancelled').catch((error) => {
            this.logger.error(`Failed to refund payment ${payment.id} for cancelled booking ${booking.id}: ${error}`);
          });
          refundNote = `Refunded 100% per cancellation policy.`;
          await this.prisma.refund.create({
            data: {
              tenantId,
              bookingId: booking.id,
              branchId: booking.branchId,
              paymentId: payment.id,
              amountCents: payment.amountCents,
              reason: dto.reason ?? 'booking cancelled',
              bearer,
              policyDriven: true,
              refundPercentBps,
              status: 'COMPLETED',
              createdByUserId,
            },
          });
        } else if (refundPercentBps <= 0) {
          refundNote = `No refund - cancelled inside the policy's no-refund window.`;
        } else {
          // payment-service's refundPayment only supports refunding a payment's FULL captured
          // amount (see services/payment/src/payment.service.ts refundPayment - it just flips
          // status to REFUNDED, no partial-amount parameter exists), and changing that service
          // is out of scope here. A true partial refund needs that service extended first, so we
          // deliberately do NOT call refundPayment for a partial entitlement - we leave the
          // payment CAPTURED and record what's owed for a human to process manually.
          const entitledCents = Math.round((payment.amountCents * refundPercentBps) / 10_000);
          refundNote = `Policy entitles a ${(refundPercentBps / 100).toFixed(0)}% refund (${entitledCents} ${payment.method === 'CASH' ? 'cents cash' : 'cents'}) - payment-service only supports full refunds today, so this needs manual processing.`;
          this.logger.warn(`Booking ${booking.id} cancelled with a partial (${refundPercentBps}bps) entitlement that could not be auto-refunded: ${refundNote}`);
          // Recorded as PENDING_MANUAL so finance's refund view surfaces the owed amount and its
          // bearer even though payment-service hasn't actually moved money yet.
          await this.prisma.refund.create({
            data: {
              tenantId,
              bookingId: booking.id,
              branchId: booking.branchId,
              paymentId: payment.id,
              amountCents: entitledCents,
              reason: dto.reason ?? 'booking cancelled (partial policy entitlement)',
              bearer,
              policyDriven: true,
              refundPercentBps,
              status: 'PENDING_MANUAL',
              createdByUserId,
            },
          });
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.ticket.updateMany({ where: { bookingId: booking.id }, data: { status: 'CANCELLED' } });
      const combinedNote = [dto.reason, refundNote].filter(Boolean).join(' | ') || undefined;
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: { status: 'CANCELLED', cancellationNote: combinedNote },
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

  /** A goodwill/manual refund that leaves the booking CONFIRMED (not cancelled) - for e.g. a
   * complaint, distinct from the policy-driven refund cancelBooking above applies automatically.
   * Fully manual, so it defaults to PLATFORM bearing the cost (not the tenant's own revenue, nor
   * the cancellation policy) unless the caller explicitly attributes it otherwise.
   *
   * At or above REFUND_APPROVAL_THRESHOLD_CENTS, this does NOT call payment-service yet: it opens
   * a four-eyes ApprovalRequest instead and parks the refund as PENDING_APPROVAL. The requester
   * (createdByUserId) can never be the one who approves it (enforced by services/approvals, not
   * here - see its ApprovalRequestService.decide) - once a different OWNER/ADMIN approves,
   * syncRefundApprovalStatus below actually processes the refund. */
  async manualRefund(tenantId: string, bookingId: string, dto: ManualRefundDto, createdByUserId: string | null = null) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, tenantId } });
    if (!booking) throw notFound('Booking');

    const payments = await this.peers.listPaymentsForBooking(bookingId);
    const capturedPayment = payments.find((p) => p.status === 'CAPTURED');
    if (!capturedPayment) throw badRequest('nothing_to_refund', 'This booking has no captured payment to refund.');

    // payment-service's refundPayment only supports refunding a payment's full captured amount
    // (no partial-amount parameter) - see the same note in cancelBooking above. Until that
    // service is extended, this endpoint can only honor a refund request for the exact
    // remaining captured amount, not an arbitrary smaller one.
    if (dto.amountCents !== capturedPayment.amountCents) {
      throw badRequest(
        'partial_refund_unsupported',
        `payment-service can only refund a payment's full amount today (${capturedPayment.amountCents} cents) - partial refunds need that service extended first.`,
      );
    }

    if (dto.amountCents >= REFUND_APPROVAL_THRESHOLD_CENTS) {
      if (!createdByUserId) {
        // manualRefund is staff-only (Roles OWNER/ADMIN/CASHIER, no @AllowGuest()), so a guest
        // can never reach here - this only guards against a future caller that forgets that.
        throw badRequest('requester_required', 'A large refund needs a known requester to open a four-eyes approval.');
      }

      const refundId = randomUUID();
      let approval;
      try {
        approval = await this.peers.createApprovalRequest({
          tenantId,
          requestType: 'booking_refund',
          referenceId: refundId,
          requestedByUserId: createdByUserId,
          amountCents: dto.amountCents,
          reason: dto.reason ?? `Manual refund for booking ${booking.pnr}`,
        });
      } catch (error) {
        rethrowInternalError(error);
      }

      return this.prisma.refund.create({
        data: {
          id: refundId,
          tenantId,
          bookingId: booking.id,
          branchId: booking.branchId,
          paymentId: capturedPayment.id,
          amountCents: dto.amountCents,
          reason: dto.reason ?? 'manual refund',
          bearer: dto.bearer ?? 'PLATFORM',
          policyDriven: false,
          refundPercentBps: null,
          status: 'PENDING_APPROVAL',
          approvalRequestId: approval.id,
          createdByUserId,
        },
      });
    }

    const refunded = await this.peers.refundPayment(capturedPayment.id, dto.reason ?? 'manual refund');
    await this.prisma.refund.create({
      data: {
        tenantId,
        bookingId: booking.id,
        branchId: booking.branchId,
        paymentId: capturedPayment.id,
        amountCents: dto.amountCents,
        reason: dto.reason ?? 'manual refund',
        bearer: dto.bearer ?? 'PLATFORM',
        policyDriven: false,
        refundPercentBps: null,
        status: 'COMPLETED',
        createdByUserId,
      },
    });
    return refunded;
  }

  /**
   * Once a refund has been parked PENDING_APPROVAL (see manualRefund above), this is how it
   * actually proceeds: no event bus wiring for this - the caller (a staff member, or a
   * screen that periodically calls this) explicitly asks "has this been decided yet?". PENDING
   * is a no-op (idempotent - safe to call repeatedly); APPROVED actually calls payment-service
   * and completes the refund; REJECTED marks it terminal with the decider's note, and the
   * captured payment is left untouched either way until APPROVED.
   */
  async syncRefundApprovalStatus(tenantId: string, bookingId: string, refundId: string) {
    const refund = await this.prisma.refund.findFirst({ where: { id: refundId, tenantId, bookingId } });
    if (!refund) throw notFound('Refund');
    if (refund.status !== 'PENDING_APPROVAL') return refund;
    if (!refund.approvalRequestId) {
      // Shouldn't happen (manualRefund always sets this together with PENDING_APPROVAL) - guard
      // rather than crash on a null dereference below.
      throw conflict('approval_request_missing', 'This refund has no associated approval request to sync.');
    }

    const approval = await this.peers.getApprovalRequest(tenantId, refund.approvalRequestId);

    if (approval.status === 'PENDING') return refund;

    if (approval.status === 'REJECTED') {
      return this.prisma.refund.update({
        where: { id: refund.id },
        data: {
          status: 'REJECTED',
          reason: [refund.reason, approval.decisionNote ? `Rejected: ${approval.decisionNote}` : 'Rejected'].filter(Boolean).join(' | '),
        },
      });
    }

    // APPROVED: now actually move the money, same as the below-threshold path in manualRefund.
    if (!refund.paymentId) throw conflict('refund_payment_missing', 'This refund has no associated payment to reverse.');
    await this.peers.refundPayment(refund.paymentId, refund.reason ?? 'manual refund (approved)');
    return this.prisma.refund.update({
      where: { id: refund.id },
      data: {
        status: 'COMPLETED',
        reason: [refund.reason, approval.decisionNote ? `Approved: ${approval.decisionNote}` : 'Approved'].filter(Boolean).join(' | '),
      },
    });
  }

  /** Per-booking refund history. Merges this service's own Refund audit rows (bearer-tracked,
   * going forward) with any older REFUNDED payments that predate the Refund table and so have
   * no row here - those are surfaced with bearer: null rather than silently dropped. */
  async listRefunds(tenantId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, tenantId } });
    if (!booking) throw notFound('Booking');

    const [refundRows, payments] = await Promise.all([
      this.prisma.refund.findMany({ where: { tenantId, bookingId }, orderBy: { createdAt: 'desc' } }),
      this.peers.listPaymentsForBooking(bookingId).catch(() => [] as Array<{ id: string; amountCents: number; method: string; status: string; refundedAt?: string | null; refundReason?: string | null }>),
    ]);
    const trackedPaymentIds = new Set(refundRows.map((r) => r.paymentId).filter(Boolean));

    const tracked = refundRows.map((r) => ({
      id: r.id,
      paymentId: r.paymentId,
      amountCents: r.amountCents,
      reason: r.reason,
      bearer: r.bearer,
      policyDriven: r.policyDriven,
      refundPercentBps: r.refundPercentBps,
      status: r.status,
      createdAt: r.createdAt,
      legacy: false,
    }));
    const legacy = (payments as Array<{ id: string; amountCents: number; method: string; status: string; refundedAt?: string | null; refundReason?: string | null }>)
      .filter((p) => p.status === 'REFUNDED' && !trackedPaymentIds.has(p.id))
      .map((p) => ({
        id: null,
        paymentId: p.id,
        amountCents: p.amountCents,
        reason: p.refundReason ?? null,
        bearer: null,
        policyDriven: null,
        refundPercentBps: null,
        status: 'COMPLETED' as const,
        createdAt: p.refundedAt ? new Date(p.refundedAt) : null,
        legacy: true,
      }));

    return [...tracked, ...legacy].sort((a, b) => {
      const at = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bt = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bt - at;
    });
  }

  /** Internal, read-only for finance's cross-booking refund management view and reconciliation
   * report (see FinanceService). Only covers Refund rows recorded since the bearer-tracking
   * feature landed - a booking's own listRefunds above additionally merges in pre-existing
   * REFUNDED payments that predate this table, but those legacy entries have no bearer or
   * tenant-wide index to filter by and so are intentionally out of scope for this tenant-wide view. */
  listRefundsForTenant(tenantId: string, filters: { status?: 'COMPLETED' | 'PENDING_MANUAL'; branchId?: string; from?: string; to?: string }) {
    const where: Prisma.RefundWhereInput = { tenantId };
    if (filters.status) where.status = filters.status;
    if (filters.branchId) where.branchId = filters.branchId;
    if (filters.from || filters.to) {
      where.createdAt = {
        ...(filters.from ? { gte: new Date(filters.from) } : {}),
        ...(filters.to ? { lte: new Date(filters.to) } : {}),
      };
    }
    return this.prisma.refund.findMany({
      where,
      include: { booking: { select: { pnr: true, passengerName: true, tripId: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Internal, read-only for finance's booking filter/reporting view. `routeId` isn't stored on
   * Booking (only `tripId` is - route membership lives in scheduling/network's own DB), so
   * rather than add a new cross-service permission to scheduling's internal routes (owned by a
   * concurrently-active change this wave) or duplicate route data here, it's resolved via the
   * same internal call this service already makes elsewhere (peers.getTripSummary, already
   * allow-listed for 'booking' callers) and filtered client-side. That means routeId-filtered
   * pagination is computed over a generous candidate page rather than the full table - correct,
   * but not efficient at very large scale.
   */
  async listBookingsForFinance(
    tenantId: string,
    filters: { branchId?: string; routeId?: string; dateFrom?: string; dateTo?: string; name?: string; page: number; limit: number },
  ) {
    const where: Prisma.BookingWhereInput = { tenantId };
    if (filters.branchId) where.branchId = filters.branchId;
    if (filters.name) where.passengerName = { contains: filters.name, mode: 'insensitive' };
    if (filters.dateFrom || filters.dateTo) {
      where.createdAt = {
        ...(filters.dateFrom ? { gte: new Date(filters.dateFrom) } : {}),
        ...(filters.dateTo ? { lte: new Date(filters.dateTo) } : {}),
      };
    }

    if (!filters.routeId) {
      const [rows, total] = await Promise.all([
        this.prisma.booking.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (filters.page - 1) * filters.limit,
          take: filters.limit,
        }),
        this.prisma.booking.count({ where }),
      ]);
      return { items: rows.map((b) => this.toFinanceBookingRow(b)), meta: { page: filters.page, limit: filters.limit, total } };
    }

    // routeId given: pull a generous candidate page (pre-routeId-filter), resolve each distinct
    // trip's route, then filter and paginate client-side.
    const candidateTake = Math.max(filters.limit * 10, 200);
    const candidates = await this.prisma.booking.findMany({ where, orderBy: { createdAt: 'desc' }, take: candidateTake });
    const tripIds = [...new Set(candidates.map((b) => b.tripId))];
    const routeByTrip = new Map<string, string | null>();
    await Promise.all(
      tripIds.map(async (tripId) => {
        try {
          const trip = await this.peers.getTripSummary(tenantId, tripId);
          routeByTrip.set(tripId, trip.routeId);
        } catch {
          routeByTrip.set(tripId, null);
        }
      }),
    );
    const matched = candidates.filter((b) => routeByTrip.get(b.tripId) === filters.routeId);
    const start = (filters.page - 1) * filters.limit;
    const page = matched.slice(start, start + filters.limit);
    return {
      items: page.map((b) => this.toFinanceBookingRow(b)),
      meta: { page: filters.page, limit: filters.limit, total: matched.length },
    };
  }

  private toFinanceBookingRow(b: {
    id: string;
    pnr: string;
    tripId: string;
    branchId: string | null;
    status: string;
    passengerName: string;
    passengerPhone: string | null;
    totalAmountCents: number;
    currency: string;
    createdAt: Date;
  }) {
    return {
      id: b.id,
      pnr: b.pnr,
      tripId: b.tripId,
      branchId: b.branchId,
      status: b.status,
      passengerName: b.passengerName,
      passengerPhone: b.passengerPhone,
      totalAmountCents: b.totalAmountCents,
      currency: b.currency,
      createdAt: b.createdAt,
    };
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
      checkInCode: t.checkInCode,
    }));
  }

  async boardTicket(tenantId: string, ticketId: string) {
    const ticket = await this.prisma.ticket.findFirst({ where: { id: ticketId, booking: { tenantId } } });
    if (!ticket) throw notFound('Ticket');
    if (ticket.status === 'CANCELLED') throw badRequest('ticket_cancelled', 'This ticket was cancelled.');
    if (ticket.status === 'BOARDED') return ticket;
    return this.prisma.ticket.update({ where: { id: ticketId }, data: { status: 'BOARDED' } });
  }

  /** Resolves a staff-entered or scanned check-in code to the ticket it belongs to, scoped to one trip. */
  private async resolveCheckInCode(tenantId: string, tripId: string, code: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { checkInCode: code.trim().toUpperCase(), booking: { tripId, tenantId } },
      include: { booking: { select: { pnr: true, passengerPhone: true } } },
    });
    if (!ticket) throw notFound('Ticket');
    return ticket;
  }

  /** Look up a code without boarding - lets a check-in screen confirm the passenger first. */
  async lookupCheckIn(tenantId: string, tripId: string, code: string) {
    const ticket = await this.resolveCheckInCode(tenantId, tripId, code);
    return {
      ticketId: ticket.id,
      pnr: ticket.booking.pnr,
      seatNumber: ticket.seatNumber,
      passengerName: ticket.passengerName,
      passengerPhone: ticket.booking.passengerPhone,
      status: ticket.status,
    };
  }

  /** One-shot scan/enter-code-and-board, for a real check-in screen. */
  async checkIn(tenantId: string, tripId: string, code: string) {
    const ticket = await this.resolveCheckInCode(tenantId, tripId, code);
    return this.boardTicket(tenantId, ticket.id);
  }

  async getOccupancy(tenantId: string, tripId: string) {
    const confirmedSeats = await this.prisma.ticket.count({
      where: { status: { in: ['ISSUED', 'BOARDED'] }, booking: { tripId, tenantId, status: 'CONFIRMED' } },
    });
    const totalSeats = await this.peers.getTripSeatCount(tenantId, tripId);
    return { tripId, totalSeats, confirmedSeats, occupancyRate: totalSeats > 0 ? Math.round((confirmedSeats / totalSeats) * 1000) / 1000 : 0 };
  }

  /**
   * New, for analytics-service's route-profitability and underperforming-trips reports: per-trip
   * booking totals this service already owns (Booking.status/totalAmountCents) - confirmed-booking
   * revenue (same "CONFIRMED" convention getOccupancy above uses for seats) plus a cancellation
   * count/rate (CANCELLED bookings are never deleted, see cancelBooking, so this is a plain count,
   * not a recomputation of any cancellation business rule). No new business logic, just aggregation
   * of fields this service already stores.
   */
  async getTripStatsForReporting(tenantId: string, tripId: string) {
    const bookings = await this.prisma.booking.findMany({
      where: { tenantId, tripId },
      select: { status: true, totalAmountCents: true },
    });
    const totalBookings = bookings.length;
    const cancelledBookings = bookings.filter((b) => b.status === 'CANCELLED').length;
    const confirmedRevenueCents = bookings
      .filter((b) => b.status === 'CONFIRMED')
      .reduce((sum, b) => sum + b.totalAmountCents, 0);
    return {
      tripId,
      totalBookings,
      cancelledBookings,
      cancellationRate: totalBookings > 0 ? Math.round((cancelledBookings / totalBookings) * 1000) / 1000 : 0,
      confirmedRevenueCents,
    };
  }

  /**
   * Passenger feedback on a completed trip (PRD "reviews: management per services" / rating).
   * `@AllowGuest()` at the controller - same ownership model as cancelBooking/confirmBooking/
   * getBooking above: the guest token only proves "a passenger of this tenant", not which
   * booking is theirs, so knowledge of the bookingId (handed back at booking time, e.g. via the
   * PNR/confirmation) is what stands in for ownership here. There's no separate reviewer
   * identity on Booking to check against - this matches the existing @AllowGuest() convention
   * documented in BookingController and mirrored in SupportService.createGuestTicket.
   */
  async submitReview(tenantId: string, bookingId: string, dto: SubmitReviewDto) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, tenantId } });
    if (!booking) throw notFound('Booking');

    const existing = await this.prisma.review.findUnique({ where: { bookingId } });
    if (existing) throw conflict('review_already_exists', 'This booking already has a review.');

    // Reuse the same internal trip-summary call holdSeats/cancelBooking already make - a trip
    // only reaches COMPLETED once scheduling has recorded it as finished, so this is the
    // authoritative check (no local trip-status mirror exists in this service's own DB).
    const trip = await this.peers.getTripSummary(tenantId, booking.tripId);
    if (trip.status !== 'COMPLETED') {
      throw badRequest(
        'trip_not_completed',
        `This trip is ${trip.status.toLowerCase()} - a review can only be submitted once the trip has completed.`,
      );
    }

    return this.prisma.review.create({
      data: {
        tenantId,
        bookingId: booking.id,
        tripId: booking.tripId,
        rating: dto.rating,
        comment: dto.comment,
        reporterType: 'CUSTOMER',
        status: 'PUBLISHED',
      },
    });
  }

  /** Staff-facing feedback listing (per trip, which doubles as "per service instance"). */
  async listReviews(tenantId: string, filters: ListReviewsQueryDto) {
    const where: Prisma.ReviewWhereInput = { tenantId };
    if (filters.tripId) where.tripId = filters.tripId;
    if (filters.status) where.status = filters.status;
    if (filters.minRating !== undefined || filters.maxRating !== undefined) {
      where.rating = {
        ...(filters.minRating !== undefined ? { gte: filters.minRating } : {}),
        ...(filters.maxRating !== undefined ? { lte: filters.maxRating } : {}),
      };
    }

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        include: { booking: { select: { pnr: true, passengerName: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.review.count({ where }),
    ]);
    return { items: rows, meta: { page, limit, total } };
  }

  /** Average rating + count for an admin dashboard widget, grouped by trip - the trip is the
   * actual "service instance" being reviewed in this data model (see the Review model's docstring;
   * routeId isn't stored on Booking/Review, only the opaque tripId, same limitation noted
   * elsewhere in this service for routeId-filtered finance reporting). */
  async getReviewSummary(tenantId: string, tripId: string) {
    const [agg, publishedCount] = await Promise.all([
      this.prisma.review.aggregate({ where: { tenantId, tripId, status: 'PUBLISHED' }, _avg: { rating: true } }),
      this.prisma.review.count({ where: { tenantId, tripId, status: 'PUBLISHED' } }),
    ]);
    return {
      tripId,
      averageRating: agg._avg.rating !== null ? Math.round(agg._avg.rating * 100) / 100 : null,
      count: publishedCount,
    };
  }

  async moderateReview(tenantId: string, reviewId: string, dto: ModerateReviewDto) {
    const review = await this.prisma.review.findFirst({ where: { id: reviewId, tenantId } });
    if (!review) throw notFound('Review');
    return this.prisma.review.update({ where: { id: reviewId }, data: { status: dto.status } });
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
