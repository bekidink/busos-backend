import { SERVICES, type ServiceName } from '@busos/contracts';
import { z } from 'zod';

const upstreamEnvKey = (service: ServiceName) => `${service.toUpperCase().replace(/-/g, '_')}_URL`;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  REDIS_URL: z.string().min(1),
  CORS_ORIGINS: z.string().default(''),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(600),
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
  TRUST_PROXY_HOPS: z.string().default('loopback, linklocal, uniquelocal'),
  DOCS_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),
  ...Object.fromEntries(SERVICES.map((s) => [upstreamEnvKey(s), z.string().min(1)])),
});

// The gateway has no Nest DI container, so it loads its own .env directly
// (services use @busos/common's loadEnv instead).
try {
  const { existsSync } = await import('node:fs');
  if (existsSync('.env')) process.loadEnvFile('.env');
} catch {
  // ignore
}

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Invalid gateway environment configuration:\n${issues}`);
}

export const env = parsed.data as z.infer<typeof envSchema>;

export const upstreams: Record<ServiceName, string> = Object.fromEntries(
  SERVICES.map((s) => [s, (env as unknown as Record<string, string>)[upstreamEnvKey(s)]]),
) as Record<ServiceName, string>;

export const corsOrigins = new Set(
  env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
);
