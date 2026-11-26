import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

export const CORRELATION_HEADER = 'x-correlation-id';

const storage = new AsyncLocalStorage<{ correlationId: string | null }>();

export function currentCorrelationId(): string | null {
  return storage.getStore()?.correlationId ?? null;
}

/** Reads the correlation id the gateway (or a prior hop) set, and makes it available via `currentCorrelationId()`. */
export function correlationMiddleware(req: Request, res: Response, next: NextFunction) {
  const header = req.headers[CORRELATION_HEADER];
  const correlationId = typeof header === 'string' && header.length > 0 ? header : null;
  storage.run({ correlationId }, next);
}
