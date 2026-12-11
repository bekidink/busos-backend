import { baseEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'payment-service';

export const env = loadEnv(
  baseEnvSchema.extend({
    TELEBIRR_WEBHOOK_SECRET: z.string().min(16),
    /** Identity's base URL, used only to resolve a platform admin's `tenantSlug` filter to a
     * tenant id for the cross-tenant transactions view (GET /platform/transactions). The
     * caller's own bearer token is forwarded to Identity's already-superadmin-gated
     * `tenants/all`, rather than plumbing a new internal/service-to-service endpoint into
     * Identity, which is out of scope here. */
    IDENTITY_URL: z.string().min(1),
  }),
);
