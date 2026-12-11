import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalRoute } from '@busos/contracts';

import { env } from './config.js';

/** Calls network, only when an active fare rule needs the route's stop distances. */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  async getRoute(tenantId: string, routeId: string): Promise<InternalRoute> {
    try {
      return await this.client.get<InternalRoute>(`${env.NETWORK_URL}/api/v1/internal/routes/${routeId}?tenantId=${tenantId}`);
    } catch {
      throw badRequest('route_unavailable', 'Could not look up that route from the network service.');
    }
  }
}
