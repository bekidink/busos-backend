import { Injectable } from '@nestjs/common';

import { upstreamUrlFor } from './config.js';

export type ComponentHealthStatus = 'operational' | 'degraded' | 'down';

/**
 * Live per-component health, fetched directly from each service's own `/health/ready` - the
 * same mechanism apps/gateway's own `/health/ready` aggregation already uses (that route is
 * `@Public()` on every service, see @busos/common's HealthModule, so no auth token is needed
 * here). Deliberately not routed through the gateway itself: this service already knows every
 * upstream's base URL the same way the gateway does (one env var per @busos/contracts
 * `ServiceName`), so hitting each service directly avoids an extra hop and an avoidable
 * dependency on the gateway being healthy to report on everything else's health.
 */
@Injectable()
export class ComponentHealthService {
  /**
   * Three-tier result, a small refinement over the gateway's own boolean ok/down: a service
   * that's reachable but reports its own dependencies unhealthy (e.g. its DB check failing, a
   * 503 from its `/health/ready`) is "degraded", distinct from one that can't be reached at
   * all ("down") - a distinction worth showing on a public status page even though the
   * gateway's own aggregation collapses both to "down".
   */
  async check(internalServiceKey: string): Promise<ComponentHealthStatus> {
    const url = upstreamUrlFor(internalServiceKey);
    if (!url) return 'down';
    try {
      const res = await fetch(`${url}/health/ready`, { signal: AbortSignal.timeout(2500) });
      return res.ok ? 'operational' : 'degraded';
    } catch {
      return 'down';
    }
  }

  async checkMany(internalServiceKeys: string[]): Promise<Record<string, ComponentHealthStatus>> {
    const unique = [...new Set(internalServiceKeys)];
    const entries = await Promise.all(unique.map(async (key) => [key, await this.check(key)] as const));
    return Object.fromEntries(entries);
  }
}
