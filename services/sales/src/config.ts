import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'sales-service';

export const env = loadEnv(
  baseEnvSchema.merge(internalCallsEnvSchema).extend({
    BOOKING_URL: z.string().min(1),
    APPROVALS_URL: z.string().min(1),
  }),
);
