import { Inject, Injectable } from '@nestjs/common';
import { INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalUsageIncrementResult } from '@busos/contracts';

import { env } from './config.js';

/** Reports metered usage to platform-billing. Identity is the one service that mints its own
 * service token (via its own /internal/token) rather than another service's. */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  /**
   * Reports a metered action to platform-billing (here: one staff membership
   * created). Called fire-and-forget by TenancyService.createMembership -
   * never awaited into the response, and any failure is caught and logged
   * there, never thrown back to the caller.
   */
  callPlatformBilling(tenantId: string, metricKey: string, amount: number): Promise<InternalUsageIncrementResult> {
    return this.client.post<InternalUsageIncrementResult>(`${env.BILLING_URL}/api/v1/billing/internal/usage/increment`, {
      tenantId,
      metricKey,
      amount,
    });
  }
}
