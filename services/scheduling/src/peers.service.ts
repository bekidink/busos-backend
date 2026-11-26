import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalCrewMember, InternalRoute, InternalVehicle } from '@busos/contracts';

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
}
