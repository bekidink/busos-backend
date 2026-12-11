import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalCrewAssignmentCheck, InternalCrewMember, InternalRoute, InternalVehicle } from '@busos/contracts';

import { env } from './config.js';

/** Calls fleet and network at trip-creation time only — never on the seat-hold hot path. */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  async getVehicle(tenantId: string, vehicleId: string): Promise<InternalVehicle> {
    try {
      return await this.client.get<InternalVehicle>(
        `${env.FLEET_URL}/api/v1/internal/vehicles/${vehicleId}?tenantId=${tenantId}`,
      );
    } catch {
      throw badRequest('vehicle_unavailable', 'Could not look up that vehicle from the fleet service.');
    }
  }

  async getRoute(tenantId: string, routeId: string): Promise<InternalRoute> {
    try {
      return await this.client.get<InternalRoute>(
        `${env.NETWORK_URL}/api/v1/internal/routes/${routeId}?tenantId=${tenantId}`,
      );
    } catch {
      throw badRequest('route_unavailable', 'Could not look up that route from the network service.');
    }
  }

  async getCrewMember(tenantId: string, crewMemberId: string): Promise<InternalCrewMember> {
    try {
      return await this.client.get<InternalCrewMember>(
        `${env.FLEET_URL}/api/v1/internal/crew/${crewMemberId}?tenantId=${tenantId}`,
      );
    } catch {
      throw badRequest('crew_member_unavailable', 'Could not look up that crew member from the fleet service.');
    }
  }

  /**
   * Fleet's crew scheduling-conflict check (qualification expiry, leave/duty overlap, rest-hour
   * buffer) - the hard gate assignCrew calls for a driver/conductor's linked CrewProfile (see
   * InternalCrewMember.crewProfileId) before completing an assignment; `crewProfileId` here is
   * fleet's CrewProfile.id, NOT the CrewMember id - assignCrew resolves it via getCrewMember
   * first and skips this call entirely when there's no linked CrewProfile. Network/5xx failures
   * are NOT swallowed into "eligible": if fleet can't be reached, we can't confirm the crew is
   * safe to assign, so this surfaces as a normal crew_eligibility_check_unavailable 400 rather
   * than silently letting the assignment through.
   */
  async checkCrewAssignmentEligibility(
    tenantId: string,
    crewProfileId: string,
    startAt: Date,
    endAt: Date,
  ): Promise<InternalCrewAssignmentCheck> {
    try {
      return await this.client.get<InternalCrewAssignmentCheck>(
        `${env.FLEET_URL}/api/v1/internal/crew/${crewProfileId}/assignment-check` +
          `?tenantId=${tenantId}&startAt=${encodeURIComponent(startAt.toISOString())}&endAt=${encodeURIComponent(endAt.toISOString())}`,
      );
    } catch {
      throw badRequest(
        'crew_eligibility_check_unavailable',
        'Could not check crew scheduling eligibility from the fleet service.',
      );
    }
  }

  /**
   * Cross-tenant: routes from every tenant that opted in via `isMarketplaceListed=true`, between
   * the given stops. Feeds `listMarketplaceTrips` below, which in turn feeds search's
   * GET /search/marketplace-trips.
   */
  findMarketplaceRoutesBetween(fromStopId: string, toStopId: string): Promise<MarketplaceRoute[]> {
    return this.client.get<MarketplaceRoute[]>(
      `${env.NETWORK_URL}/api/v1/internal/marketplace/routes?fromStopId=${fromStopId}&toStopId=${toStopId}`,
    );
  }
}

export interface MarketplaceRoute {
  id: string;
  tenantId: string;
  name: string;
}
