import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'identity-service';

const identityEnvSchema = baseEnvSchema.merge(internalCallsEnvSchema).extend({
  /** Billing is the one service identity itself calls out to (to report staff_users usage
   * after creating a membership) - IDENTITY_URL above is identity's own URL, so it can mint
   * itself a service token the same way any other caller does. */
  BILLING_URL: z.string().min(1),
  /** Base64-encoded PKCS8 PEM of this service's RS256 private signing key. Only identity holds this. */
  JWT_PRIVATE_KEY: z.string().min(1),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  SERVICE_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  GUEST_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(1800),
  /** JSON object mapping clientId (service name) -> shared secret, for internal/token issuance. */
  SERVICE_CLIENT_SECRETS: z.string().min(2),
  /** Optional: only set in environments with a real Google OAuth app configured. The
   * google.strategy.ts falls back to placeholder values when these are absent, so the
   * service still boots and `/auth/google` still exists - it just can't complete a real
   * round-trip against Google until these are supplied. */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().default('http://localhost:4000/api/v1/auth/google/callback'),
  /** Enterprise SSO (generic OIDC federation, see src/sso). The redirect_uri sent to every
   * tenant's IdP for the authorization-code flow - must be registered as an allowed redirect URI
   * on each tenant's IdP app registration, so it's one fixed gateway-facing URL, not per-tenant. */
  SSO_CALLBACK_URL: z.string().default('http://localhost:4000/api/v1/auth/sso/callback'),
  /** HMAC key for signing/verifying the OIDC `state` param (see src/sso/sso-state.ts). Dev-only
   * default below - MUST be overridden with a long random secret in any real deployment, since
   * anyone who knows it could forge a state value. */
  SSO_STATE_SECRET: z.string().min(16).default('dev-only-sso-state-secret-change-in-production'),
});

export const env = loadEnv(identityEnvSchema);

export const serviceClientSecrets: Record<string, string> = JSON.parse(env.SERVICE_CLIENT_SECRETS);
