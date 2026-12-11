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
  'pricing',
  'platform-billing',
  'compliance',
  'file-storage',
  'kyc',
  'support',
  'parcel',
  'search',
  'procurement',
  'loyalty',
  'integration',
  'analytics',
  'approvals',
  'status-page',
  'data-ops',
  'risk',
] as const;

export type ServiceName = (typeof SERVICES)[number];

export const ROUTES: [pattern: string, service: ServiceName][] = [
  ['/api/v1/auth', 'identity'],
  ['/api/v1/tenants', 'identity'],
  ['/api/v1/branches', 'identity'],
  ['/api/v1/memberships', 'identity'],
  ['/api/v1/sessions', 'identity'],
  ['/api/v1/devices', 'identity'],
  // Organizational reference-data hierarchy (Advanced Expansion v2.0 PRD): operator groups,
  // legal entities, brands, departments. New, distinct top-level prefixes - none nested under
  // '/api/v1/platform' (claimed catch-all, see notes below) or under each other.
  ['/api/v1/operator-groups', 'identity'],
  ['/api/v1/legal-entities', 'identity'],
  ['/api/v1/brands', 'identity'],
  ['/api/v1/departments', 'identity'],
  // NOTE: '/api/v1/platform' below is already claimed by 'platform-billing' (billing/banners
  // admin screens). Identity's own tenant-less platform-admin endpoints (tenant onboarding,
  // cross-tenant user search, platform-role catalog, session management) live under this
  // distinct '/platform-admin' prefix instead, to avoid colliding with that existing route.
  ['/api/v1/platform-admin', 'identity'],
  // Enterprise SSO (generic OIDC federation): tenant-admin configuration of identity providers.
  // New, distinct top-level prefix - the parallel login/callback routes live under the existing
  // '/api/v1/auth' prefix above ('/api/v1/auth/sso/...'), so only this config-CRUD surface needs
  // its own entry.
  ['/api/v1/sso-providers', 'identity'],

  ['/api/v1/vehicles', 'fleet'],
  ['/api/v1/seat-maps', 'fleet'],
  ['/api/v1/crew', 'fleet'],
  // Vehicle maintenance/workshop: defect-status updates and the work-order lifecycle live under
  // these distinct top-level prefixes (not nested under /vehicles) - see fleet.controller.ts.
  ['/api/v1/defects', 'fleet'],
  ['/api/v1/work-orders', 'fleet'],

  ['/api/v1/stops', 'network'],
  ['/api/v1/routes', 'network'],
  ['/api/v1/districts', 'network'],
  ['/api/v1/terminal-bays', 'network'],

  // Seat-holds and availability are the Inventory/Booking split (PRD 18.1); a
  // trip's own CRUD, status and crew assignment stay with Network-and-trips
  // and its co-deployed Dispatch — so these specific sub-routes must be
  // checked before the general /api/v1/trips entry below.
  ['/api/v1/trips/:tripId/availability', 'inventory'],
  ['/api/v1/trips/:tripId/inventory', 'inventory'],
  ['/api/v1/add-on-services', 'inventory'],
  // Food-and-related-services add-on selections for a booking are listed under Booking's own
  // '/api/v1/bookings' prefix, so this specific sub-route must be checked before the general
  // '/api/v1/bookings' entry below (same "more specific sub-route first" pattern as this file's
  // other inventory/booking trip-route split).
  ['/api/v1/bookings/:bookingId/add-on-selections', 'inventory'],
  ['/api/v1/trips/:tripId/seat-holds', 'booking'],
  ['/api/v1/trips/:tripId/manifest', 'booking'],
  ['/api/v1/trips/:tripId/occupancy', 'booking'],
  ['/api/v1/trips/:tripId/check-in', 'booking'],
  ['/api/v1/trips/:tripId/assign-crew', 'scheduling'],
  ['/api/v1/trips/:tripId/status', 'scheduling'],
  ['/api/v1/schedules', 'scheduling'],
  ['/api/v1/trips', 'scheduling'],

  ['/api/v1/bookings', 'booking'],
  ['/api/v1/cancellation-policy', 'booking'],
  // Staff-facing review feedback listing/summary/moderation (POST .../bookings/:id/review itself
  // is already covered by the '/api/v1/bookings' prefix above).
  ['/api/v1/reviews', 'booking'],

  ['/api/v1/brokers', 'sales'],
  ['/api/v1/agents', 'sales'],
  // Corporate/institutional customer accounts (B2B on-account billing): distinct from
  // brokers/agents above (sellers earning commission), this is the buyer-side account.
  ['/api/v1/corporate-accounts', 'sales'],

  ['/api/v1/cashier-sessions', 'finance'],
  ['/api/v1/settlements', 'finance'],
  ['/api/v1/payouts', 'finance'],
  ['/api/v1/reports', 'finance'],
  // Booking-filtered finance reporting: bookings listing, reconciliation and refund management
  // (see FinanceController). A new, distinct prefix rather than nesting under an existing one
  // that's claimed elsewhere (same "/api/v1/platform is claimed" pattern noted throughout this
  // file - here it's just additive, since no '/api/v1/finance' entry existed yet).
  ['/api/v1/finance', 'finance'],

  ['/api/v1/billing', 'platform-billing'],
  ['/api/v1/platform', 'platform-billing'],
  ['/api/v1/banners', 'platform-billing'],

  ['/api/v1/fare-rules', 'pricing'],
  ['/api/v1/fare-modifiers', 'pricing'],
  ['/api/v1/promo-codes', 'pricing'],
  ['/api/v1/quote', 'pricing'],

  ['/api/v1/audit-log', 'compliance'],
  ['/api/v1/emergency-incidents', 'compliance'],
  ['/api/v1/claims', 'compliance'],

  ['/api/v1/files', 'file-storage'],
  ['/api/v1/subjects', 'kyc'],
  // Platform-admin cross-tenant KYC review. NOT nested under '/api/v1/platform' (see the
  // platform-billing/payment/support notes above) - that prefix is a catch-all declared
  // first, so a sub-path "carved out" of it is shadowed. A distinct, non-nested prefix
  // avoids the collision, same fix applied elsewhere in this table.
  ['/api/v1/platform-kyc', 'kyc'],
  ['/api/v1/tickets', 'support'],
  // Platform-admin cross-tenant ticket visibility. NOT nested under '/api/v1/platform'
  // (see the platform-billing/payment/kyc notes above) - that prefix is a catch-all
  // declared first, so a sub-path carved out of it would be shadowed. A distinct,
  // non-nested prefix avoids the collision, same fix applied elsewhere in this table.
  ['/api/v1/platform-support-tickets', 'support'],
  ['/api/v1/no-show-reports', 'support'],
  // Customer CRM & support extensions (SLA/escalation lives under the existing
  // '/api/v1/tickets' entry above). New, distinct top-level prefixes - none nested
  // under '/api/v1/platform' (claimed catch-all, see notes above).
  ['/api/v1/customer-profiles', 'support'],
  ['/api/v1/lost-property', 'support'],
  ['/api/v1/call-logs', 'support'],
  ['/api/v1/parcels', 'parcel'],
  ['/api/v1/baggage', 'parcel'],
  ['/api/v1/search', 'search'],

  // Customer loyalty/points program and promotional-voucher codes. New, distinct top-level
  // prefix - none nested under an existing claimed catch-all (see the platform/platform-admin
  // notes above for that recurring collision).
  ['/api/v1/loyalty', 'loyalty'],

  // Supplier/purchase-order back-office procurement (supplier registry, requisition and
  // purchase-order lifecycle through goods receipt). New, distinct top-level prefixes.
  ['/api/v1/suppliers', 'procurement'],
  ['/api/v1/requisitions', 'procurement'],
  ['/api/v1/purchase-orders', 'procurement'],

  ['/api/v1/webhooks', 'payment'],
  // '/api/v1/platform' is already claimed by 'platform-billing' (see the identity
  // '/platform-admin' note above for the same collision). A new, wholly distinct prefix
  // avoids carving a sub-path out of platform-billing's claimed namespace.
  ['/api/v1/platform-transactions', 'payment'],
  // New, parallel payment-intents/attempts/chargebacks flow alongside the legacy internal-only
  // Payment model (see services/payment/src/payment-intent.controller.ts and
  // chargeback.controller.ts) - distinct top-level prefixes, nothing nested under the existing
  // entries above.
  ['/api/v1/payment-intents', 'payment'],
  ['/api/v1/chargebacks', 'payment'],

  ['/api/v1/notifications', 'notification'],
  ['/api/v1/notification-event-types', 'notification'],

  // Developer platform for external partners (travel agencies, aggregators, corporate booking
  // tools): partner API-key issuance/verification and outbound webhook delivery. New, distinct
  // top-level prefixes - none nested under an existing claimed catch-all (see the
  // platform/platform-admin notes above for that recurring collision).
  ['/api/v1/partner-credentials', 'integration'],
  ['/api/v1/partner-auth', 'integration'],
  ['/api/v1/webhook-subscriptions', 'integration'],
  ['/api/v1/webhook-deliveries', 'integration'],

  // Lightweight v1 operational-reporting layer (saved report definitions + a handful of
  // cross-domain aggregate reports composed from existing services). New, distinct top-level
  // prefix - none nested under an existing claimed catch-all.
  ['/api/v1/analytics', 'analytics'],

  // Standalone "four-eyes" approval-request workflow (PRD-style financial control, same concept
  // as procurement's own inline requisition/PO approval) - staff-facing queue + decide actions.
  // Creation and the requesting-service poll route live under approvals' own 'internal/' prefix
  // (never reachable from outside the gateway, per this file's header note), so only the
  // staff-facing surface needs a public entry here. New, distinct top-level prefix.
  ['/api/v1/approval-requests', 'approvals'],

  // Public "is BusOS up" operational status page: platform-wide component health, incident
  // reports/timelines, and maintenance windows (no tenantId on any of it - see
  // services/status-page's schema header). New, distinct top-level prefix; covers both the
  // public read surface (/status-page/components|overview|incidents) and the platform-only
  // admin surface (/status-page/admin/...) declared in status-page.controller.ts.
  ['/api/v1/status-page', 'status-page'],

  // Bulk CSV import/export admin utility for operators migrating onto BusOS (route/stop and
  // fare reference data) - stages a preview, a human confirms, then it calls network's/pricing's
  // own internal create endpoints per valid row. New, distinct top-level prefix.
  ['/api/v1/data-ops', 'data-ops'],

  // Internal reporting on booking/payment activity patterns for human review (configured count
  // thresholds, append-only observations, staff review notes) - never blocks or alters any other
  // service's request, see services/risk's schema header. Three distinct top-level prefixes.
  ['/api/v1/activity-rules', 'risk'],
  ['/api/v1/activity-observations', 'risk'],
  ['/api/v1/review-notes', 'risk'],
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
