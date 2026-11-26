import { Inject, Injectable } from '@nestjs/common';
import { INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalPaymentRecord } from '@busos/contracts';

import { env } from './config.js';

@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  listPayments(
    tenantId: string,
    filters: { branchId?: string; from: string; to: string; method?: string },
  ): Promise<InternalPaymentRecord[]> {
    const params = new URLSearchParams({ tenantId, from: filters.from, to: filters.to });
    if (filters.branchId) params.set('branchId', filters.branchId);
    if (filters.method) params.set('method', filters.method);
    return this.client.get<InternalPaymentRecord[]>(`${env.SCHEDULING_URL}/api/v1/internal/payments?${params}`);
  }

  listPaymentsForTrip(tenantId: string, tripId: string): Promise<InternalPaymentRecord[]> {
    const params = new URLSearchParams({ tenantId, tripId });
    return this.client.get<InternalPaymentRecord[]>(`${env.SCHEDULING_URL}/api/v1/internal/payments?${params}`);
  }
}
