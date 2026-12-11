import { randomUUID } from 'node:crypto';

import { CORRELATION_HEADER } from '@busos/common';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { Redis } from 'ioredis';

import { corsOrigins, env, upstreams } from './config.js';
import { resolveService, type ServiceName } from './routes.js';

const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 });
const app = express();

app.disable('x-powered-by');
app.set('trust proxy', env.TRUST_PROXY_HOPS);

const errorBody = (req: Request, code: string, message: string) => ({
  error: { code, message },
  correlationId: req.headers[CORRELATION_HEADER] ?? null,
});

// Correlation ID first, so every log line and upstream request carries it.
app.use((req, res, next) => {
  const incoming = req.headers[CORRELATION_HEADER];
  const id = typeof incoming === 'string' && /^[\w-]{8,128}$/.test(incoming) ? incoming : randomUUID();
  req.headers[CORRELATION_HEADER] = id;
  res.setHeader(CORRELATION_HEADER, id);
  next();
});

app.use((req, _res, next) => {
  if (!req.path.startsWith('/health')) {
    // eslint-disable-next-line no-console
    console.log(`${req.method} ${req.path} [${req.headers[CORRELATION_HEADER]}]`);
  }
  next();
});

app.use(helmet());

// CORS: explicit allowlist only. Native mobile apps don't send Origin and are unaffected.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && corsOrigins.has(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
    res.setHeader('access-control-allow-headers', 'authorization, content-type, idempotency-key, x-correlation-id');
    res.setHeader('access-control-allow-methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader('access-control-expose-headers', 'x-correlation-id, retry-after');
    res.setHeader('access-control-max-age', '600');
  }
  if (req.method === 'OPTIONS') {
    res.status(origin && corsOrigins.has(origin) ? 204 : 403).end();
    return;
  }
  next();
});

// ---- Health ---------------------------------------------------------------------

app.get('/health/live', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/health/ready', async (_req, res) => {
  const checks = await Promise.all(
    Object.entries(upstreams).map(async ([name, url]) => {
      try {
        const r = await fetch(`${url}/health/ready`, { signal: AbortSignal.timeout(2000) });
        return [name, r.ok ? 'ok' : 'down'] as const;
      } catch {
        return [name, 'down'] as const;
      }
    }),
  );
  const redisOk = await redis.ping().then(() => true, () => false);
  const all = { ...Object.fromEntries(checks), redis: redisOk ? 'ok' : 'down' };
  const ok = Object.values(all).every((s) => s === 'ok');
  res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'down', checks: all });
});

// ---- Routing, rate limiting, proxying --------------------------------------------

/** Rejects unknown and internal paths before they reach any service. */
const route = (req: Request, res: Response, next: NextFunction) => {
  const service = resolveService(req.originalUrl);
  if (!service) {
    res.status(404).json(errorBody(req, 'not_found', 'Not found'));
    return;
  }
  res.locals.service = service;
  next();
};

/**
 * Fixed one-minute windows per client IP, counted in Redis so the limit holds
 * across gateway instances. Auth routes get a much tighter budget. If Redis is
 * down the request is let through: an outage shouldn't take the API down.
 */
const rateLimit = async (req: Request, res: Response, next: NextFunction) => {
  const auth = res.locals.service === 'identity';
  const limit = auth ? env.AUTH_RATE_LIMIT_PER_MINUTE : env.RATE_LIMIT_PER_MINUTE;
  const key = `gw:${auth ? 'auth' : 'api'}:${req.ip}`;
  try {
    const hits = await redis.incr(key);
    if (hits === 1) await redis.pexpire(key, 60_000);
    res.setHeader('ratelimit-limit', limit);
    res.setHeader('ratelimit-remaining', Math.max(limit - hits, 0));
    if (hits > limit) {
      const ttl = await redis.pttl(key);
      res.setHeader('retry-after', Math.ceil(Math.max(ttl, 0) / 1000));
      res.status(429).json(errorBody(req, 'rate_limited', 'Too many requests; try again shortly'));
      return;
    }
  } catch {
    // Redis unavailable: fail open.
  }
  next();
};

const proxies = Object.fromEntries(
  Object.entries(upstreams).map(([name, target]) => [
    name,
    createProxyMiddleware<Request, Response>({
      target,
      changeOrigin: true,
      xfwd: true,
      proxyTimeout: 30_000,
      timeout: 30_000,
      // Lets the notification service's websocket gateway (see services/notification) be reached
      // through the gateway. Harmless for every other, HTTP-only upstream: `ws:true` only changes
      // behavior for an actual `upgrade` request, and we only ever forward those below for routes
      // that resolve to a service (see the `server.on('upgrade', ...)` handler).
      ws: true,
      on: {
        error: (err, req, res) => {
          // eslint-disable-next-line no-console
          console.error(`upstream error (${name}):`, err);
          // For a normal HTTP request `res` is an Express Response; for a websocket upgrade (now
          // possible since `ws: true` above) it's the raw net.Socket instead (and can be undefined),
          // which has no `.status`/`.headersSent` - handling only the Response shape here crashed
          // the whole gateway process on any upstream hiccup during a live websocket connection.
          if (res && typeof (res as Response).status === 'function') {
            const response = res as Response;
            if (!response.headersSent) {
              response.status(502).json(errorBody(req as Request, 'upstream_unavailable', 'The service is temporarily unavailable'));
            }
            return;
          }
          const socket = res as unknown as { destroyed?: boolean; destroy?: () => void } | undefined;
          if (socket?.destroy && !socket.destroyed) socket.destroy();
        },
      },
    }),
  ]),
) as Record<ServiceName, ReturnType<typeof createProxyMiddleware>>;

app.use(route, rateLimit, (req: Request, res: Response, next: NextFunction) => {
  // Mounted at the root, so Express passes the full original path through unchanged.
  proxies[res.locals.service as ServiceName](req, res, next);
});

const server = app.listen(env.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`BusOS API gateway listening on :${env.PORT}`);
});
server.headersTimeout = 30_000;
server.requestTimeout = 60_000;

// WebSocket upgrade proxying: Express/http-proxy-middleware only forward a normal request/response
// cycle; an `upgrade` (the HTTP handshake a websocket connection starts with) bypasses Express
// entirely and must be wired up on the raw http.Server. Today only the notification service's
// socket.io gateway uses this (mounted under '/api/v1/notifications/socket.io/', so it resolves
// through the existing notification route below) - this handler is generic, so any other service
// that later adds a websocket gateway under a routed prefix gets upgrade proxying for free.
server.on('upgrade', (req, socket, head) => {
  const service = resolveService(req.url ?? '');
  const proxy = service ? proxies[service] : null;
  if (!proxy) {
    socket.destroy();
    return;
  }
  // An http.Server 'upgrade' socket is always a real net.Socket at runtime; @types/node just
  // widens it to the more general Duplex, which http-proxy-middleware's types don't accept.
  proxy.upgrade(req, socket as import('node:net').Socket, head);
});

const shutdown = () => {
  server.close(() => {
    redis.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
