import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'platform-billing-service';

export const env = loadEnv(baseEnvSchema);
