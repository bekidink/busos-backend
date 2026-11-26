// Public route table: path pattern -> owning service. Patterns are checked in
// order and the first match wins, so a specific sub-route (e.g. a single
// trip's availability) must be listed before the more general prefix it sits
// under (e.g. plain /trips CRUD). `:param` matches exactly one path segment.
// Anything not listed is 404 at the gateway, and internal service-to-service
// routes are never reachable from outside it.

export const SERVICES = [
  'identity',
  'fleet',
  'network',
  'scheduling',
  'inventory',
  'booking',
  'payment',
  'sales',
  'finance',
  'notification',
] as const;

export type ServiceName = (typeof SERVICES)[number];

export const ROUTES: [pattern: string, service: ServiceName][] = [
  ['/api/v1/auth', 'identity'],
  ['/api/v1/tenants', 'identity'],
  ['/api/v1/branches', 'identity'],
  ['/api/v1/memberships', 'identity'],

  ['/api/v1/vehicles', 'fleet'],
  ['/api/v1/seat-maps', 'fleet'],
  ['/api/v1/crew', 'fleet'],

  ['/api/v1/stops', 'network'],
  ['/api/v1/routes', 'network'],

  // Seat-holds and availability are the Inventory/Booking split (PRD 18.1); a
  // trip's own CRUD, status and crew assignment stay with Network-and-trips
  // and its co-deployed Dispatch — so these specific sub-routes must be
  // checked before the general /api/v1/trips entry below.
  ['/api/v1/trips/:tripId/availability', 'inventory'],
  ['/api/v1/trips/:tripId/seat-holds', 'booking'],
  ['/api/v1/trips/:tripId/manifest', 'booking'],
  ['/api/v1/trips/:tripId/occupancy', 'booking'],
  ['/api/v1/trips/:tripId/assign-crew', 'scheduling'],
  ['/api/v1/trips/:tripId/status', 'scheduling'],
  ['/api/v1/schedules', 'scheduling'],
  ['/api/v1/trips', 'scheduling'],

  ['/api/v1/bookings', 'booking'],

  ['/api/v1/brokers', 'sales'],
  ['/api/v1/agents', 'sales'],

  ['/api/v1/cashier-sessions', 'finance'],
  ['/api/v1/settlements', 'finance'],
  ['/api/v1/payouts', 'finance'],
  ['/api/v1/billing', 'finance'],
  ['/api/v1/reports', 'finance'],

  ['/api/v1/notifications', 'notification'],
];

function patternMatches(pattern: string, pathSegments: string[]): boolean {
  const patternSegments = pattern.split('/').filter(Boolean);
  if (pathSegments.length < patternSegments.length) return false;
  for (let i = 0; i < patternSegments.length; i++) {
    const seg = patternSegments[i]!;
    if (seg.startsWith(':')) continue;
    if (seg !== pathSegments[i]) return false;
  }
  return true;
}

/** First pattern (in declared order) whose segments match the start of the request path. */
export function resolveService(path: string): ServiceName | null {
  const clean = path.split('?')[0]!.replace(/\/+$/, '');
  if (isInternalPath(clean)) return null;
  const pathSegments = clean.split('/').filter(Boolean);
  for (const [pattern, service] of ROUTES) {
    if (patternMatches(pattern, pathSegments)) return service;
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
