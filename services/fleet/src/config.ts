import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'fleet-service';

export const env = loadEnv(baseEnvSchema.merge(internalCallsEnvSchema).extend({ BILLING_URL: z.string().min(1) }));
