import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalUsageIncrementResult } from '@busos/contracts';

import { env } from './config.js';

/** Calls file-storage to confirm a fileId is real before attaching it as a document, and
 * reports metered usage to platform-billing. */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  async confirmFileExists(fileId: string): Promise<void> {
    try {
      await this.client.get(`${env.FILE_STORAGE_URL}/api/v1/internal/files/${fileId}`);
    } catch {
      throw badRequest('file_unavailable', 'Could not find that file in the file storage service.');
    }
  }

  /**
   * Reports a metered action to platform-billing (here: one vehicle created).
   * Called fire-and-forget by FleetService.createVehicle - never awaited into
   * the response, and any failure is caught and logged there, never thrown
   * back to the caller.
   */
  callPlatformBilling(tenantId: string, metricKey: string, amount: number): Promise<InternalUsageIncrementResult> {
    return this.client.post<InternalUsageIncrementResult>(`${env.BILLING_URL}/api/v1/billing/internal/usage/increment`, {
      tenantId,
      metricKey,
      amount,
    });
  }
}
