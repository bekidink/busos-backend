import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'parcel-service';

export const env = loadEnv(
  baseEnvSchema.merge(internalCallsEnvSchema).extend({
    SCHEDULING_URL: z.string().min(1),
    FEE_CENTS_PER_KG: z.coerce.number().int().positive().default(5000),
  }),
);
