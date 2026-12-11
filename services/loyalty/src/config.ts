import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'loyalty-service';

export const env = loadEnv(baseEnvSchema);
