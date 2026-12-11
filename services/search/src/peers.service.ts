import { Inject, Injectable } from '@nestjs/common';
import { INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalRoute } from '@busos/contracts';

import { env } from './config.js';

interface TripForSearch {
  id: string;
  departureAt: string;
  departureAtEthiopian: string;
  status: string;
  basePriceCents: number;
  currency: string;
}

/** What scheduling's cross-tenant /internal/marketplace/trips returns - a TripForSearch plus the owning route/tenant, since results span multiple tenants. */
interface MarketplaceTripForSearch extends TripForSearch {
  routeId: string;
  routeName: string;
  tenantId: string;
}

@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  findRoutesBetween(tenantId: string, fromStopId: string, toStopId: string): Promise<(InternalRoute & { name: string })[]> {
    return this.client.get(
      `${env.NETWORK_URL}/api/v1/internal/routes?tenantId=${tenantId}&fromStopId=${fromStopId}&toStopId=${toStopId}`,
    );
  }

  listTripsForRoute(tenantId: string, routeId: string, date?: string): Promise<TripForSearch[]> {
    const dateParam = date ? `&date=${date}` : '';
    return this.client.get(`${env.SCHEDULING_URL}/api/v1/internal/routes/${routeId}/trips?tenantId=${tenantId}${dateParam}`);
  }

  /** Cross-tenant: trips for marketplace-listed routes between two stops, across every tenant that opted in. */
  listMarketplaceTrips(fromStopId: string, toStopId: string, date?: string): Promise<MarketplaceTripForSearch[]> {
    const dateParam = date ? `&date=${date}` : '';
    return this.client.get(
      `${env.SCHEDULING_URL}/api/v1/internal/marketplace/trips?fromStopId=${fromStopId}&toStopId=${toStopId}${dateParam}`,
    );
  }

  /**
   * tenantId -> display name, via Identity's public tenant directory (`GET /api/v1/tenants`,
   * @Public(), no service token needed) - same pattern services/support uses to resolve a
   * tenantSlug. A plain fetch rather than the service-token INTERNAL_CLIENT above, since this
   * route is public by design and not gated by @Internal().
   */
  async listTenantNames(): Promise<Map<string, string>> {
    const res = await fetch(`${env.IDENTITY_URL.replace(/\/+$/, '')}/api/v1/tenants`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return new Map();
    const tenants = (await res.json()) as { id: string; name: string }[];
    return new Map(tenants.map((t) => [t.id, t.name]));
  }
}
