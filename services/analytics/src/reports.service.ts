import { Injectable } from '@nestjs/common';
import { badRequest } from '@busos/common';

import { buildBuckets, type Granularity } from './bucket.util.js';
import { PeersService } from './peers.service.js';
import type { ReportTypeValue } from './report-definition.dto.js';

export interface OccupancyByRouteParams {
  dateFrom: string;
  dateTo: string;
}

export interface RevenueTrendParams {
  dateFrom: string;
  dateTo: string;
  granularity: Granularity;
  branchId?: string;
}

export interface CashierVarianceParams {
  dateFrom: string;
  dateTo: string;
  branchId?: string;
}

export interface RouteProfitabilityParams {
  dateFrom: string;
  dateTo: string;
}

export interface UnderperformingTripsParams {
  dateFrom: string;
  dateTo: string;
  minOccupancyThreshold: number;
  minCancellationRateThreshold: number;
}

/**
 * The 3 concrete v1 aggregate reports. Each composes data purely by calling other services'
 * existing (or newly-but-minimally-exposed) internal endpoints via PeersService and aggregating
 * the results here - no seat-counting, revenue-summing or variance math is duplicated from the
 * owning service.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly peers: PeersService) {}

  /** For each route: total seats available vs seats booked across trips in the window, as a
   * percentage. Trips-per-route comes from scheduling; seats-available/booked per trip comes
   * from booking's existing occupancy computation (which already accounts for inventory) - this
   * service only sums those per-trip numbers into a per-route total. */
  async occupancyByRoute(tenantId: string, params: OccupancyByRouteParams) {
    const trips = await this.peers.listTrips(tenantId, { from: params.dateFrom, to: params.dateTo });
    const occupancies = await Promise.all(trips.map((trip) => this.peers.getOccupancy(tenantId, trip.id)));

    const byRoute = new Map<string, { routeId: string; tripCount: number; totalSeats: number; bookedSeats: number }>();
    trips.forEach((trip, i) => {
      const occ = occupancies[i];
      if (!occ) return;
      const row = byRoute.get(trip.routeId) ?? { routeId: trip.routeId, tripCount: 0, totalSeats: 0, bookedSeats: 0 };
      row.tripCount += 1;
      row.totalSeats += occ.totalSeats;
      row.bookedSeats += occ.confirmedSeats;
      byRoute.set(trip.routeId, row);
    });

    const routes = [...byRoute.values()]
      .map((r) => ({
        ...r,
        occupancyPercent: r.totalSeats > 0 ? Math.round((r.bookedSeats / r.totalSeats) * 10_000) / 100 : 0,
      }))
      .sort((a, b) => b.occupancyPercent - a.occupancyPercent);

    return { dateFrom: params.dateFrom, dateTo: params.dateTo, tripsConsidered: trips.length, routes };
  }

  /** Buckets finance's existing revenue report by the requested granularity - finance's endpoint
   * doesn't bucket on its own, so this calls it once per bucket window and assembles the series. */
  async revenueTrend(tenantId: string, params: RevenueTrendParams) {
    const buckets = buildBuckets(params.dateFrom, params.dateTo, params.granularity);
    const reports = await Promise.all(
      buckets.map((b) => this.peers.getRevenueReport(tenantId, { from: b.from, to: b.to, branchId: params.branchId })),
    );

    return {
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      granularity: params.granularity,
      series: buckets.map((b, i) => ({
        bucketStart: b.from,
        bucketEnd: b.to,
        totalCents: reports[i]!.totalCents,
        transactionCount: reports[i]!.transactionCount,
        byMethod: reports[i]!.byMethod,
      })),
    };
  }

  /** Cashier sessions with a non-zero expected-vs-actual cash variance, biggest first. Finance
   * already computes and stores `varianceCents` at session-close time; this only filters/sorts. */
  async cashierVariance(tenantId: string, params: CashierVarianceParams) {
    const sessions = await this.peers.listCashierSessions(tenantId, {
      from: params.dateFrom,
      to: params.dateTo,
      branchId: params.branchId,
    });
    const withVariance = sessions
      .filter((s) => s.varianceCents !== null && s.varianceCents !== 0)
      .sort((a, b) => Math.abs(b.varianceCents!) - Math.abs(a.varianceCents!));

    return {
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      sessionsConsidered: sessions.length,
      sessions: withVariance,
    };
  }

  /**
   * For each route: total confirmed-booking revenue across trips in the window (summed here from
   * booking's existing per-trip `getTripStatsForReporting`, same composition style as
   * occupancyByRoute above) minus an estimated operating cost.
   *
   * Cost-attribution limitation (deliberately NOT estimated): fleet's `FuelTransaction` is only
   * ever linked to a `vehicleId` + timestamp, never to a trip or route (see
   * services/fleet/prisma/schema.prisma). Scheduling's `Trip` does carry a `vehicleId`, but a
   * single vehicle routinely serves multiple different routes (fleet's `VehicleRouteAssignment`
   * is an explicit many-to-many "earmarked for" planning link, and is documented there as having
   * "no effect on trip creation or booking logic"). Summing a vehicle's fuel spend in the window
   * and attributing all of it to one route would double-count/misattribute cost whenever that
   * vehicle also ran other routes in the same period - that's not a clean attribution, so rather
   * than fabricate a per-route cost estimate, this report returns `costDataAvailable: false` and
   * ranks by revenue only. If fuel (or any other cost) ever gets a `tripId`/`routeId` on write,
   * this is the one place that needs to change.
   */
  async routeProfitability(tenantId: string, params: RouteProfitabilityParams) {
    const trips = await this.peers.listTrips(tenantId, { from: params.dateFrom, to: params.dateTo });
    const stats = await Promise.all(trips.map((trip) => this.peers.getTripStats(tenantId, trip.id)));

    const byRoute = new Map<string, { routeId: string; tripCount: number; revenueCents: number }>();
    trips.forEach((trip, i) => {
      const s = stats[i];
      if (!s) return;
      const row = byRoute.get(trip.routeId) ?? { routeId: trip.routeId, tripCount: 0, revenueCents: 0 };
      row.tripCount += 1;
      row.revenueCents += s.confirmedRevenueCents;
      byRoute.set(trip.routeId, row);
    });

    const routes = [...byRoute.values()].sort((a, b) => b.revenueCents - a.revenueCents);

    return {
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      tripsConsidered: trips.length,
      costDataAvailable: false,
      costLimitationNote:
        "No clean per-route cost attribution exists: fleet's FuelTransaction records are linked only to a vehicle and timestamp, not to a trip or route, and vehicles commonly serve multiple routes in a given period. Routes below are ranked by confirmed-booking revenue only - no cost estimate is fabricated.",
      routes,
    };
  }

  /**
   * Flags individual trips (not routes) whose occupancy falls below `minOccupancyThreshold` or
   * whose cancellation rate exceeds `minCancellationRateThreshold`, for a human scheduler to
   * review. Informational only - this never changes a schedule, cancels a trip, or takes any
   * action; occupancy comes as-is from booking's existing getOccupancy (seats), cancellation
   * counts from the same getTripStatsForReporting call route-profitability uses above - no
   * occupancy or cancellation math is recomputed here, only the threshold comparison and sort.
   */
  async underperformingTrips(tenantId: string, params: UnderperformingTripsParams) {
    const trips = await this.peers.listTrips(tenantId, { from: params.dateFrom, to: params.dateTo });
    const [occupancies, stats] = await Promise.all([
      Promise.all(trips.map((trip) => this.peers.getOccupancy(tenantId, trip.id))),
      Promise.all(trips.map((trip) => this.peers.getTripStats(tenantId, trip.id))),
    ]);

    const flagged = trips
      .map((trip, i) => {
        const occ = occupancies[i];
        const stat = stats[i];
        if (!occ || !stat) return null;

        const reasons: Array<'LOW_OCCUPANCY' | 'HIGH_CANCELLATION_RATE'> = [];
        if (occ.occupancyRate < params.minOccupancyThreshold) reasons.push('LOW_OCCUPANCY');
        if (stat.cancellationRate > params.minCancellationRateThreshold) reasons.push('HIGH_CANCELLATION_RATE');
        if (reasons.length === 0) return null;

        return {
          tripId: trip.id,
          routeId: trip.routeId,
          departureAt: trip.departureAt,
          status: trip.status,
          totalSeats: occ.totalSeats,
          confirmedSeats: occ.confirmedSeats,
          occupancyRate: occ.occupancyRate,
          totalBookings: stat.totalBookings,
          cancelledBookings: stat.cancelledBookings,
          cancellationRate: stat.cancellationRate,
          reasons,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => a.occupancyRate - b.occupancyRate || b.cancellationRate - a.cancellationRate);

    return {
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      minOccupancyThreshold: params.minOccupancyThreshold,
      minCancellationRateThreshold: params.minCancellationRateThreshold,
      tripsConsidered: trips.length,
      flaggedCount: flagged.length,
      trips: flagged,
    };
  }

  /** Dispatches a saved ReportDefinition's reportType+parameters to the matching report above -
   * backs `POST /analytics/report-definitions/:id/run`. */
  run(tenantId: string, reportType: string, parameters: Record<string, unknown>) {
    switch (reportType as ReportTypeValue) {
      case 'occupancy_by_route':
        return this.occupancyByRoute(tenantId, parameters as unknown as OccupancyByRouteParams);
      case 'revenue_trend':
        return this.revenueTrend(tenantId, parameters as unknown as RevenueTrendParams);
      case 'cashier_variance':
        return this.cashierVariance(tenantId, parameters as unknown as CashierVarianceParams);
      case 'route_profitability':
        return this.routeProfitability(tenantId, parameters as unknown as RouteProfitabilityParams);
      case 'underperforming_trips':
        return this.underperformingTrips(tenantId, parameters as unknown as UnderperformingTripsParams);
      default:
        throw badRequest('unknown_report_type', `Unknown report type: ${reportType}`);
    }
  }
}
