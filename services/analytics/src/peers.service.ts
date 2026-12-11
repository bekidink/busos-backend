import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';

import { env } from './config.js';

/** Trimmed shape of scheduling's Trip row - only what occupancy-by-route needs. */
export interface PeerTrip {
  id: string;
  tenantId: string;
  routeId: string;
  departureAt: string;
  status: string;
}

/** Exactly what booking's existing `getOccupancy` already computes per trip - reused as-is,
 * never recomputed here (it already resolves total seats via inventory internally). */
export interface PeerOccupancy {
  tripId: string;
  totalSeats: number;
  confirmedSeats: number;
  occupancyRate: number;
}

/** Exactly finance's existing `GET /reports/revenue` shape. */
export interface PeerRevenueReport {
  from: string;
  to: string;
  totalCents: number;
  transactionCount: number;
  byMethod: Record<string, number>;
  byBranch: Record<string, number>;
}

/** Exactly what booking's existing `getTripStatsForReporting` already computes per trip - reused
 * as-is (never recomputed here): confirmed-booking revenue and cancellation counts/rate. */
export interface PeerTripStats {
  tripId: string;
  totalBookings: number;
  cancelledBookings: number;
  cancellationRate: number;
  confirmedRevenueCents: number;
}

/** Trimmed shape of finance's CashierSession row. */
export interface PeerCashierSession {
  id: string;
  tenantId: string;
  branchId: string;
  userId: string;
  openedAt: string;
  closedAt: string | null;
  status: 'OPEN' | 'CLOSED';
  openingFloatCents: number;
  closingCashCents: number | null;
  expectedCashCents: number | null;
  varianceCents: number | null;
}

/**
 * Composes other services' *existing* internal/reporting endpoints - this service never
 * recomputes seat counts, revenue totals or cash variance itself, it only fans out, sums and
 * buckets what those services already return (see reports.service.ts).
 */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  /** New, minimal internal endpoint on scheduling (see services/scheduling/src/internal.controller.ts) -
   * a thin delegation to its existing `SchedulingService.listTrips`, exposed for a tenant-wide
   * date-range query (the existing route-scoped `listTripsForRoute` internal endpoint can't answer
   * "every route in this window" without already knowing every routeId up front). */
  async listTrips(tenantId: string, filters: { from: string; to: string; routeId?: string }): Promise<PeerTrip[]> {
    const params = new URLSearchParams({ tenantId, from: filters.from, to: filters.to });
    if (filters.routeId) params.set('routeId', filters.routeId);
    try {
      return await this.client.get<PeerTrip[]>(`${env.SCHEDULING_URL}/api/v1/internal/reporting/trips?${params}`);
    } catch {
      throw badRequest('trips_unavailable', 'Could not look up trips from the scheduling service.');
    }
  }

  /** New, minimal internal endpoint on booking (see services/booking/src/internal.controller.ts) -
   * a thin delegation to its existing `BookingService.getOccupancy`, which already resolves total
   * vs confirmed seats per trip (via inventory). No seat-counting logic is duplicated here. */
  async getOccupancy(tenantId: string, tripId: string): Promise<PeerOccupancy | null> {
    const params = new URLSearchParams({ tenantId });
    try {
      return await this.client.get<PeerOccupancy>(`${env.BOOKING_URL}/api/v1/internal/reporting/occupancy/${tripId}?${params}`);
    } catch {
      return null; // A trip that can't be resolved (e.g. cancelled mid-window) is skipped, not fatal.
    }
  }

  /** New, minimal internal endpoint on finance (see services/finance/src/internal.controller.ts) -
   * a thin delegation to its existing `FinanceService.getRevenueReport`. Bucketing by granularity
   * happens here (PeersService caller), by calling this once per bucket window - finance's own
   * endpoint already does the "sum payments over [from,to]" work; it's never reimplemented. */
  async getRevenueReport(
    tenantId: string,
    filters: { from: string; to: string; branchId?: string },
  ): Promise<PeerRevenueReport> {
    const params = new URLSearchParams({ tenantId, from: filters.from, to: filters.to });
    if (filters.branchId) params.set('branchId', filters.branchId);
    try {
      return await this.client.get<PeerRevenueReport>(`${env.FINANCE_URL}/api/v1/internal/reporting/revenue?${params}`);
    } catch {
      throw badRequest('revenue_unavailable', 'Could not look up revenue from the finance service.');
    }
  }

  /** New, minimal internal endpoint on booking (see services/booking/src/internal.controller.ts) -
   * a thin delegation to its existing `BookingService.getTripStatsForReporting`, which already
   * resolves confirmed-booking revenue and cancellation counts for a trip. Used by both
   * route-profitability (revenue) and underperforming-trips (cancellation rate). */
  async getTripStats(tenantId: string, tripId: string): Promise<PeerTripStats | null> {
    const params = new URLSearchParams({ tenantId });
    try {
      return await this.client.get<PeerTripStats>(`${env.BOOKING_URL}/api/v1/internal/reporting/trip-stats/${tripId}?${params}`);
    } catch {
      return null; // A trip that can't be resolved (e.g. cancelled mid-window) is skipped, not fatal.
    }
  }

  /** New, minimal internal endpoint on finance - a thin delegation to its existing
   * `FinanceService.listSessions` (extended with an optional date-range filter it didn't need
   * before any caller queried it by window). Variance is already computed and stored by finance
   * at close time; this never recomputes it. */
  async listCashierSessions(
    tenantId: string,
    filters: { from: string; to: string; branchId?: string },
  ): Promise<PeerCashierSession[]> {
    const params = new URLSearchParams({ tenantId, from: filters.from, to: filters.to });
    if (filters.branchId) params.set('branchId', filters.branchId);
    try {
      return await this.client.get<PeerCashierSession[]>(
        `${env.FINANCE_URL}/api/v1/internal/reporting/cashier-sessions?${params}`,
      );
    } catch {
      throw badRequest('cashier_sessions_unavailable', 'Could not look up cashier sessions from the finance service.');
    }
  }
}
