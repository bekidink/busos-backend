import { Inject, Injectable } from '@nestjs/common';
import { badRequest, CORRELATION_HEADER, currentCorrelationId, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';

import { env } from './config.js';

/** Calls file-storage only to confirm a fileId is real before attaching it as evidence. */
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
   * Resolves a tenant slug to its tenantId for the `tenantSlug` submission filter.
   * There's no internal (service-token) route in identity for this lookup, and adding
   * one is out of scope for a kyc-only change, so this forwards the calling platform
   * admin's own bearer token to identity's existing superadmin-gated directory
   * (`GET /api/v1/tenants/all`) - the same permission this caller already has, just reused.
   */
  async resolveTenantIdBySlug(bearerToken: string, tenantSlug: string): Promise<string | null> {
    let res: Response;
    try {
      res = await fetch(`${env.IDENTITY_URL}/api/v1/tenants/all`, {
        headers: {
          authorization: bearerToken,
          [CORRELATION_HEADER]: currentCorrelationId() ?? crypto.randomUUID(),
        },
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      throw badRequest('tenant_lookup_failed', 'Could not reach identity to resolve that tenant slug.');
    }
    if (!res.ok) throw badRequest('tenant_lookup_failed', 'Could not resolve that tenant slug.');
    const tenants = (await res.json()) as Array<{ id: string; slug: string }>;
    return tenants.find((t) => t.slug === tenantSlug)?.id ?? null;
  }
}
