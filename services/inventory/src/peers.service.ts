import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalTripSeatSnapshot } from '@busos/contracts';

import { env } from './config.js';

/** Calls scheduling once per trip touched, to lazily mirror its seats and stop sequence. */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  async getTripSeatSnapshot(tenantId: string, tripId: string): Promise<InternalTripSeatSnapshot> {
    try {
      return await this.client.get<InternalTripSeatSnapshot>(
        `${env.SCHEDULING_URL}/api/v1/internal/trips/${tripId}/seat-snapshot?tenantId=${tenantId}`,
      );
    } catch {
      throw badRequest('trip_unavailable', 'Could not look up that trip from the scheduling service.');
    }
  }
}
