import { baseEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'identity-service';

const identityEnvSchema = baseEnvSchema.extend({
  /** Base64-encoded PKCS8 PEM of this service's RS256 private signing key. Only identity holds this. */
  JWT_PRIVATE_KEY: z.string().min(1),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  SERVICE_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  /** JSON object mapping clientId (service name) -> shared secret, for internal/token issuance. */
  SERVICE_CLIENT_SECRETS: z.string().min(2),
});

export const env = loadEnv(identityEnvSchema);

export const serviceClientSecrets: Record<string, string> = JSON.parse(env.SERVICE_CLIENT_SECRETS);
