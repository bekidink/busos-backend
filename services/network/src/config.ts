import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'network-service';

export const env = loadEnv(baseEnvSchema);
