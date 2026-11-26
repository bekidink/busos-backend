import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'fleet-service';

export const env = loadEnv(baseEnvSchema);
