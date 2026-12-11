import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'risk-service';

// This service is only ever called BY other services (and read by staff) - it never calls
// another service's internal API itself, same shape as approvals'/compliance's config.ts.
export const env = loadEnv(baseEnvSchema);
