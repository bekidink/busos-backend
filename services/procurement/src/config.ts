import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'procurement-service';

export const env = loadEnv(
  baseEnvSchema.merge(internalCallsEnvSchema).extend({
    APPROVALS_URL: z.string().min(1),
  }),
);
