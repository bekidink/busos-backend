import { baseEnvSchema, loadEnv } from '@busos/common';

export const SERVICE_NAME = 'notification-service';

export const env = loadEnv(baseEnvSchema);
