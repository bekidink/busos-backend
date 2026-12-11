import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT, InternalCallError } from '@busos/common';
import type { InternalClient } from '@busos/common';

import { env } from './config.js';

export interface PeerRouteStop {
  id: string;
  stopId: string;
  sequence: number;
  distanceFromOriginKm: number;
  offsetMinutes: number;
  stop: PeerStop;
}

export interface PeerRoute {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  /**
   * Only present because network's listRoutes (the method backing both the public GET /routes
   * and data-ops' GET internal/tenant-routes) always includes the sequence-ordered stop list -
   * see services/network/src/network.service.ts#listRoutes. Optional here only because this
   * interface is shared with other callers of listRoutes-shaped data; fares' existing validation
   * never reads this field (only `.id`/`.code`), so adding it changes nothing for 'fares'.
   * Used by data-ops' 'routes' import/export support (see data-ops.service.ts).
   */
  stops?: PeerRouteStop[];
}

export interface PeerStop {
  id: string;
  tenantId: string;
  name: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
}

export interface PeerFareRule {
  id: string;
  tenantId: string;
  routeId: string;
  baseFareCents: number;
  perKmCents: number;
  currency: string;
  active: boolean;
}

/**
 * Calls network's and pricing's `/internal/*` routes with a service token (see
 * packages/common/src/internal/internal-client.ts) - the same pattern as every other
 * cross-service caller in the monorepo (e.g. services/parcel/src/peers.service.ts calling
 * scheduling, services/pricing/src/peers.service.ts calling network).
 *
 * The three endpoints this depends on (network's POST/GET internal/stops and
 * GET internal/tenant-routes, pricing's POST/GET internal/fare-rules) are new, additive
 * `@Internal('data-ops')` routes added to those services alongside their existing ones -
 * no existing endpoint or validation logic was touched; see network.controller.ts /
 * pricing's internal.controller.ts for the new handlers, which just call the same
 * NetworkService/PricingService methods their existing public routes already call.
 */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  async listRoutes(tenantId: string): Promise<PeerRoute[]> {
    try {
      return await this.client.get<PeerRoute[]>(`${env.NETWORK_URL}/api/v1/internal/tenant-routes?tenantId=${tenantId}`);
    } catch {
      throw badRequest('network_unavailable', 'Could not look up routes from the network service.');
    }
  }

  async listStops(tenantId: string): Promise<PeerStop[]> {
    try {
      return await this.client.get<PeerStop[]>(`${env.NETWORK_URL}/api/v1/internal/tenant-stops?tenantId=${tenantId}`);
    } catch {
      throw badRequest('network_unavailable', 'Could not look up stops from the network service.');
    }
  }

  /** Create-only (see schema header comment) - always inserts a new Stop row. */
  async createStop(
    tenantId: string,
    dto: { name: string; city: string; latitude?: number; longitude?: number },
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
      await this.client.post(`${env.NETWORK_URL}/api/v1/internal/stops?tenantId=${tenantId}`, dto);
      return { ok: true };
    } catch (error) {
      return { ok: false, message: peerErrorMessage(error) };
    }
  }

  /**
   * Create-only, like createStop above - always inserts a new Route (+ its RouteStop rows).
   * Calls network's new `internal/routes` endpoint, which is a thin `@Internal('data-ops')`
   * passthrough to the SAME `NetworkService.createRoute` the existing public POST /routes
   * already calls - so route creation's existing validation (ArrayMinSize(2) on `stops`, the
   * (tenantId, code) unique constraint, etc.) is reused unchanged, not reimplemented. See
   * network.controller.ts's "data-ops bulk import/export" section.
   */
  async createRoute(
    tenantId: string,
    dto: { name: string; code: string; stops: { stopId: string; distanceFromOriginKm: number; offsetMinutes: number }[] },
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
      await this.client.post(`${env.NETWORK_URL}/api/v1/internal/routes?tenantId=${tenantId}`, dto);
      return { ok: true };
    } catch (error) {
      return { ok: false, message: peerErrorMessage(error) };
    }
  }

  async listFareRules(tenantId: string): Promise<PeerFareRule[]> {
    try {
      return await this.client.get<PeerFareRule[]>(`${env.PRICING_URL}/api/v1/internal/fare-rules?tenantId=${tenantId}`);
    } catch {
      throw badRequest('pricing_unavailable', 'Could not look up fare rules from the pricing service.');
    }
  }

  /**
   * pricing's own createFareRule is an upsert-by-(tenantId,routeId) (see
   * services/pricing/src/pricing.service.ts) - calling it twice for the same route updates
   * the existing FareRule rather than erroring. That's pricing's existing, unmodified
   * behavior; data-ops just reports it via the row's `willCreate` flag (see data-ops.service.ts).
   */
  async createFareRule(
    tenantId: string,
    dto: { routeId: string; baseFareCents: number; perKmCents?: number },
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
      await this.client.post(`${env.PRICING_URL}/api/v1/internal/fare-rules?tenantId=${tenantId}`, dto);
      return { ok: true };
    } catch (error) {
      return { ok: false, message: peerErrorMessage(error) };
    }
  }
}

function peerErrorMessage(error: unknown): string {
  if (error instanceof InternalCallError) {
    const body = error.body as { error?: { message?: string } } | null;
    return body?.error?.message ?? `Target service rejected the row with status ${error.status}.`;
  }
  return 'Target service call failed (network error or timeout).';
}
