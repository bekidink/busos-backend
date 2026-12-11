import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalTripSummary } from '@busos/contracts';

import { env } from './config.js';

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
}
