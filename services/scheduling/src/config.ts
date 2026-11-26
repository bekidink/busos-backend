import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'scheduling-service';

export const env = loadEnv(
  baseEnvSchema.merge(internalCallsEnvSchema).extend({
    FLEET_URL: z.string().min(1),
    NETWORK_URL: z.string().min(1),
    DEFAULT_HOLD_MINUTES: z.coerce.number().int().positive().default(10),
  }),
);
