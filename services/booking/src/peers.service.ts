import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalHoldResult, InternalPayment, InternalSeatBooking, InternalTripSummary } from '@busos/contracts';

import { env } from './config.js';

/** Calls scheduling (trip validity), Inventory (seat holds) and Payment (capture/refund). */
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

  listPaymentsForBooking(bookingId: string): Promise<InternalPayment[]> {
    return this.client.get<InternalPayment[]>(`${env.PAYMENT_URL}/api/v1/internal/bookings/${bookingId}/payments`);
  }
}
