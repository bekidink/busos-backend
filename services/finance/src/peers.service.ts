import { Inject, Injectable } from '@nestjs/common';
import { INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalPaymentRecord } from '@busos/contracts';

import { env } from './config.js';

export interface FinanceBookingRow {
  id: string;
  pnr: string;
  tripId: string;
  branchId: string | null;
  status: string;
  passengerName: string;
  passengerPhone: string | null;
  totalAmountCents: number;
  currency: string;
  createdAt: string;
}

export interface FinanceBookingsPage {
  items: FinanceBookingRow[];
  meta: { page: number; limit: number; total: number };
}

export type RefundBearer = 'CUSTOMER' | 'PLATFORM' | 'TENANT';
export type RefundStatus = 'COMPLETED' | 'PENDING_MANUAL';

export interface FinanceRefundRow {
  id: string;
  bookingId: string;
  branchId: string | null;
  paymentId: string | null;
  amountCents: number;
  reason: string | null;
  bearer: RefundBearer;
  policyDriven: boolean;
  refundPercentBps: number | null;
  status: RefundStatus;
  createdByUserId: string | null;
  createdAt: string;
  booking: { pnr: string; passengerName: string; tripId: string };
}

@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  listPayments(
    tenantId: string,
    filters: { branchId?: string; from: string; to: string; method?: string },
  ): Promise<InternalPaymentRecord[]> {
    const params = new URLSearchParams({ tenantId, from: filters.from, to: filters.to });
    if (filters.branchId) params.set('branchId', filters.branchId);
    if (filters.method) params.set('method', filters.method);
    return this.client.get<InternalPaymentRecord[]>(`${env.PAYMENT_URL}/api/v1/internal/payments?${params}`);
  }

  listPaymentsForTrip(tenantId: string, tripId: string): Promise<InternalPaymentRecord[]> {
    const params = new URLSearchParams({ tenantId, tripId });
    return this.client.get<InternalPaymentRecord[]>(`${env.PAYMENT_URL}/api/v1/internal/payments?${params}`);
  }

  /** Backs `GET /finance/bookings` - delegates to booking-service, which owns booking data. */
  listBookingsForReport(
    tenantId: string,
    filters: { branchId?: string; routeId?: string; dateFrom?: string; dateTo?: string; name?: string; page: number; limit: number },
  ): Promise<FinanceBookingsPage> {
    const params = new URLSearchParams({ tenantId, page: String(filters.page), limit: String(filters.limit) });
    if (filters.branchId) params.set('branchId', filters.branchId);
    if (filters.routeId) params.set('routeId', filters.routeId);
    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) params.set('dateTo', filters.dateTo);
    if (filters.name) params.set('name', filters.name);
    return this.client.get<FinanceBookingsPage>(`${env.BOOKING_URL}/api/v1/internal/reporting/bookings?${params}`);
  }

  /** Backs `GET /finance/refunds` and the reconciliation report - delegates to booking-service,
   * which owns refund records (see its Refund model / internal.controller.ts). */
  listRefunds(
    tenantId: string,
    filters: { status?: RefundStatus; branchId?: string; from?: string; to?: string },
  ): Promise<FinanceRefundRow[]> {
    const params = new URLSearchParams({ tenantId });
    if (filters.status) params.set('status', filters.status);
    if (filters.branchId) params.set('branchId', filters.branchId);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    return this.client.get<FinanceRefundRow[]>(`${env.BOOKING_URL}/api/v1/internal/reporting/refunds?${params}`);
  }
}
