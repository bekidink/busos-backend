import { baseEnvSchema, loadEnv } from '@busos/common';
import type { ServiceName } from '@busos/contracts';

export const SERVICE_NAME = 'status-page-service';

// loadEnv's .env loading is a side effect on `process.env` itself (see @busos/common/env.ts),
// so every per-service *_URL var below is readable off `process.env` whether or not
// baseEnvSchema declares it - no need to enumerate all ~23 of them in the schema just to read
// them back out again.
export const env = loadEnv(baseEnvSchema);

/** Same env-var naming convention as apps/gateway/src/config.ts's `upstreamEnvKey`, so this
 * service can reuse the exact same .env values the gateway already has for every upstream. */
export const upstreamEnvKey = (service: ServiceName) => `${service.toUpperCase().replace(/-/g, '_')}_URL`;

/** The configured base URL for a service's own internal key (e.g. "booking" -> BOOKING_URL),
 * or undefined if this deployment never set one - callers must treat that as "down". */
export function upstreamUrlFor(internalServiceKey: string): string | undefined {
  return process.env[upstreamEnvKey(internalServiceKey as ServiceName)];
}
