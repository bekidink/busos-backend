import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'integration-service';

export const env = loadEnv(baseEnvSchema);
