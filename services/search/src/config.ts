import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'search-service';

export const env = loadEnv(
  baseEnvSchema.merge(internalCallsEnvSchema).extend({
    NETWORK_URL: z.string().min(1),
    SCHEDULING_URL: z.string().min(1),
    CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(30),
  }),
);
