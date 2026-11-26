import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'payment-service';

export const env = loadEnv(baseEnvSchema);
