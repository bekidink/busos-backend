import { Inject, Injectable } from '@nestjs/common';
import { badRequest, REDIS } from '@busos/common';
import type { Redis } from 'ioredis';

import { env } from './config.js';
import { PeersService } from './peers.service.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class SearchService {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly peers: PeersService,
  ) {}

  async searchTrips(tenantId: string, fromStopId: string, toStopId: string, date?: string) {
    if (!UUID_RE.test(fromStopId) || !UUID_RE.test(toStopId)) {
      throw badRequest('invalid_stop_id', 'fromStopId and toStopId must both be valid stop ids.');
    }

    const cacheKey = `search:trips:${tenantId}:${fromStopId}:${toStopId}:${date ?? 'any'}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const routes = await this.peers.findRoutesBetween(tenantId, fromStopId, toStopId);
    const results = (
      await Promise.all(
        routes.map(async (route) => {
          const trips = await this.peers.listTripsForRoute(tenantId, route.id, date);
          return trips
            .filter((trip) => trip.status === 'SCHEDULED' || trip.status === 'BOARDING')
            .map((trip) => ({
              tripId: trip.id,
              routeId: route.id,
              routeName: route.name,
              departureAt: trip.departureAt,
              departureAtEthiopian: trip.departureAtEthiopian,
              status: trip.status,
              basePriceCents: trip.basePriceCents,
              currency: trip.currency,
            }));
        }),
      )
    ).flat();

    results.sort((a, b) => a.departureAt.localeCompare(b.departureAt));
    await this.redis.set(cacheKey, JSON.stringify(results), 'EX', env.CACHE_TTL_SECONDS);
    return results;
  }

  /**
   * Cross-tenant marketplace search: the one deliberate exception to tenant scoping in this
   * codebase. Unlike `searchTrips` above, this is NOT given a tenantId at all - a rider browsing
   * the marketplace isn't scoped to any single operator, and the only routes that can ever come
   * back are ones each operator explicitly opted in to publish (Route.isMarketplaceListed=true,
   * enforced server-side by network/scheduling, not by this cache key or any client input).
   * `searchTrips` is completely untouched by this addition.
   */
  async searchMarketplaceTrips(fromStopId: string, toStopId: string, date?: string) {
    if (!UUID_RE.test(fromStopId) || !UUID_RE.test(toStopId)) {
      throw badRequest('invalid_stop_id', 'fromStopId and toStopId must both be valid stop ids.');
    }

    const cacheKey = `search:marketplace-trips:${fromStopId}:${toStopId}:${date ?? 'any'}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const [trips, tenantNames] = await Promise.all([
      this.peers.listMarketplaceTrips(fromStopId, toStopId, date),
      this.peers.listTenantNames(),
    ]);

    const results = trips
      .filter((trip) => trip.status === 'SCHEDULED' || trip.status === 'BOARDING')
      .map((trip) => ({
        tripId: trip.id,
        routeId: trip.routeId,
        routeName: trip.routeName,
        tenantId: trip.tenantId,
        tenantName: tenantNames.get(trip.tenantId) ?? null,
        departureAt: trip.departureAt,
        departureAtEthiopian: trip.departureAtEthiopian,
        status: trip.status,
        basePriceCents: trip.basePriceCents,
        currency: trip.currency,
      }));

    results.sort((a, b) => a.departureAt.localeCompare(b.departureAt));
    await this.redis.set(cacheKey, JSON.stringify(results), 'EX', env.CACHE_TTL_SECONDS);
    return results;
  }
}
