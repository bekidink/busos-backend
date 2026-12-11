import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT, rethrowInternalError } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type {
  InternalApprovalRequest,
  InternalHoldResult,
  InternalPayment,
  InternalQuote,
  InternalSeatBooking,
  InternalTripSummary,
  InternalUsageIncrementResult,
} from '@busos/contracts';

import { env } from './config.js';

/** Calls scheduling (trip validity), Inventory (seat holds), Payment (capture/refund) and
 * Approvals (four-eyes sign-off for a large manual refund - see BookingService.manualRefund). */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  async getTripSummary(tenantId: string, tripId: string): Promise<InternalTripSummary> {
    try {
      return await this.client.get<InternalTripSummary>(`${env.SCHEDULING_URL}/api/v1/internal/trips/${tripId}?tenantId=${tenantId}`);
    } catch {
      throw badRequest('trip_unavailable', 'Could not look up that trip from the scheduling service.');
    }
  }

  async getTripSeatCount(tenantId: string, tripId: string): Promise<number> {
    const snapshot = await this.client.get<{ seats: unknown[] }>(
      `${env.SCHEDULING_URL}/api/v1/internal/trips/${tripId}/seat-snapshot?tenantId=${tenantId}`,
    );
    return snapshot.seats.length;
  }

  holdSeats(
    tenantId: string,
    tripId: string,
    body: { fromStopId: string; toStopId: string; seatIds: string[]; bookingId: string; holdMinutes?: number },
  ): Promise<InternalHoldResult> {
    return this.client.post<InternalHoldResult>(
      `${env.INVENTORY_URL}/api/v1/internal/trips/${tripId}/seat-holds?tenantId=${tenantId}`,
      body,
    );
  }

  confirmSeatBookings(bookingId: string): Promise<InternalSeatBooking[]> {
    return this.client.post<InternalSeatBooking[]>(`${env.INVENTORY_URL}/api/v1/internal/seat-bookings/confirm`, { bookingId });
  }

  releaseSeatBookings(bookingId: string): Promise<{ ok: true }> {
    return this.client.post<{ ok: true }>(`${env.INVENTORY_URL}/api/v1/internal/seat-bookings/release`, { bookingId });
  }

  createPayment(body: {
    tenantId: string;
    bookingId: string;
    tripId: string;
    branchId?: string;
    amountCents: number;
    method: string;
    reference?: string;
  }): Promise<InternalPayment> {
    return this.client.post<InternalPayment>(`${env.PAYMENT_URL}/api/v1/internal/payments`, body);
  }

  refundPayment(paymentId: string, reason?: string): Promise<InternalPayment> {
    return this.client.post<InternalPayment>(`${env.PAYMENT_URL}/api/v1/internal/payments/${paymentId}/refund`, { reason });
  }

  /** Opens a PENDING four-eyes approval request against the approvals service. */
  createApprovalRequest(body: {
    tenantId: string;
    requestType: string;
    referenceId: string;
    requestedByUserId: string;
    amountCents?: number;
    reason: string;
  }): Promise<InternalApprovalRequest> {
    return this.client.post<InternalApprovalRequest>(`${env.APPROVALS_URL}/api/v1/internal/approval-requests`, body);
  }

  /** Polls an approval request's current outcome - see BookingService.syncRefundApprovalStatus. */
  getApprovalRequest(tenantId: string, approvalRequestId: string): Promise<InternalApprovalRequest> {
    return this.client.get<InternalApprovalRequest>(
      `${env.APPROVALS_URL}/api/v1/internal/approval-requests/${approvalRequestId}?tenantId=${tenantId}`,
    );
  }

  listPaymentsForBooking(bookingId: string): Promise<InternalPayment[]> {
    return this.client.get<InternalPayment[]>(`${env.PAYMENT_URL}/api/v1/internal/bookings/${bookingId}/payments`);
  }

  /**
   * Falls back to a flat per-seat price (the trip's own `basePriceCents`) if
   * Pricing rejects the quote (e.g. an invalid promo code) or is unreachable,
   * rather than blocking every booking on a non-critical service. A rejected
   * promo code is still surfaced to the caller, not silently swallowed.
   */
  /**
   * Reports a metered action to platform-billing (here: one booking created).
   * Called fire-and-forget by BookingService.holdSeats - never awaited into
   * the response, and any failure is caught and logged there, never thrown
   * back to the caller.
   */
  callPlatformBilling(tenantId: string, metricKey: string, amount: number): Promise<InternalUsageIncrementResult> {
    return this.client.post<InternalUsageIncrementResult>(`${env.BILLING_URL}/api/v1/billing/internal/usage/increment`, {
      tenantId,
      metricKey,
      amount,
    });
  }

  async getQuote(
    tenantId: string,
    body: { routeId: string; fromStopId: string; toStopId: string; seatCount: number; fallbackFareCentsPerSeat: number; promoCode?: string },
  ): Promise<InternalQuote> {
    try {
      return await this.client.post<InternalQuote>(`${env.PRICING_URL}/api/v1/internal/quote?tenantId=${tenantId}`, body);
    } catch (error) {
      if (body.promoCode) rethrowInternalError(error);
      return {
        amountCents: body.fallbackFareCentsPerSeat * body.seatCount,
        currency: 'ETB',
        breakdown: { fareRuleApplied: false, pricingUnavailable: true },
      };
    }
  }
}
