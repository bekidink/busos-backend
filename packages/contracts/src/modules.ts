// Public route table: path prefix -> owning service. Anything not listed is
// 404 at the gateway, and internal service-to-service routes are never
// reachable from outside it.

export const SERVICES = ['identity', 'fleet', 'network', 'scheduling', 'finance', 'notification'] as const;

export type ServiceName = (typeof SERVICES)[number];

export const ROUTES: [prefix: string, service: ServiceName][] = [
  ['/api/v1/auth', 'identity'],
  ['/api/v1/tenants', 'identity'],
  ['/api/v1/branches', 'identity'],
  ['/api/v1/memberships', 'identity'],
  ['/api/v1/vehicles', 'fleet'],
  ['/api/v1/seat-maps', 'fleet'],
  ['/api/v1/crew', 'fleet'],
  ['/api/v1/stops', 'network'],
  ['/api/v1/routes', 'network'],
  ['/api/v1/schedules', 'scheduling'],
  ['/api/v1/trips', 'scheduling'],
  ['/api/v1/bookings', 'scheduling'],
  ['/api/v1/brokers', 'scheduling'],
  ['/api/v1/cashier-sessions', 'finance'],
  ['/api/v1/settlements', 'finance'],
  ['/api/v1/payouts', 'finance'],
  ['/api/v1/billing', 'finance'],
  ['/api/v1/reports', 'finance'],
  ['/api/v1/notifications', 'notification'],
];

/** Matches whole path segments only: `/api/v1/trips` matches `/api/v1/trips/x`, not `/api/v1/tripsx`. */
export function resolveService(path: string): ServiceName | null {
  const clean = path.split('?')[0]!.replace(/\/+$/, '');
  if (isInternalPath(clean)) return null;
  for (const [prefix, service] of ROUTES) {
    if (clean === prefix || clean.startsWith(`${prefix}/`)) return service;
  }
  return null;
}

/** Decoded and case-folded, so `/api/v1/%69nternal` and `/API/V1/Internal` don't slip through. */
export function isInternalPath(path: string) {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return true; // malformed encoding: refuse
  }
  return /(^|\/)internal(\/|$)/i.test(decoded) || decoded.includes('..');
}
