import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'approvals-service';

// This service is only ever called BY other services (and read by staff) - it never calls
// another service's internal API itself, so unlike e.g. booking/parcel it needs no
// SERVICE_CLIENT_ID/SECRET/IDENTITY_URL (see @busos/common's internalCallsEnvSchema) - same
// shape as compliance's config.ts.
export const env = loadEnv(baseEnvSchema);
