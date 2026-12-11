import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'compliance-service';

export const env = loadEnv(baseEnvSchema);
