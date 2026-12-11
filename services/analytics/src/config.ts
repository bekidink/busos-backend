import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'analytics-service';

export const env = loadEnv(
  baseEnvSchema.merge(internalCallsEnvSchema).extend({
    SCHEDULING_URL: z.string().min(1),
    BOOKING_URL: z.string().min(1),
    FINANCE_URL: z.string().min(1),
  }),
);
