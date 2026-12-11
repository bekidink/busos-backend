import { z } from 'zod';
import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'support-service';

// Support stays standalone for its own data (no internal-call client, no service
// token wiring) - but resolving a tenant slug to a tenant id for the platform-admin
// cross-tenant ticket list needs *something*. Identity's tenant directory is a
// @Public() route (no service token required), so a plain base URL is enough.
const supportEnvSchema = baseEnvSchema.extend({
  IDENTITY_URL: z.string().optional(),
});

export const env = loadEnv(supportEnvSchema);
