import type { MembershipRole } from '@busos/contracts';

/** Fixed catalog of fine-grained permission strings a tenant can grant per role.
 * NOTE (scope): this is a data layer only. The ~15 other services' existing
 * @Roles(...) checks are NOT retrofitted to consult this table - enforcing these
 * fine-grained permissions end-to-end would mean touching every service that has
 * a @Roles() decorator today, which is a much larger follow-on effort. This gives
 * tenants a place to express intent and a UI to manage it; wiring enforcement
 * through to each service's guards is future work. */
export const PERMISSIONS = [
  'MANAGE_STAFF',
  'MANAGE_BRANCHES',
  'MANAGE_NETWORK',
  'MANAGE_FLEET',
  'MANAGE_TRIPS',
  'MANAGE_PRICING',
  'MANAGE_SALES',
  'VIEW_FINANCE',
  'MANAGE_FINANCE',
  'CHECK_IN',
  'MANAGE_SUPPORT',
  'VIEW_REPORTS',
  'MANAGE_KYC',
  'MANAGE_PARCELS',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL_PERMISSIONS: readonly Permission[] = PERMISSIONS;

/** Seeded once per tenant, the first time its permission mapping is read and none exists yet. */
export const DEFAULT_ROLE_PERMISSIONS: Record<MembershipRole, readonly Permission[]> = {
  OWNER: ALL_PERMISSIONS,
  ADMIN: ALL_PERMISSIONS,
  DISPATCHER: ['MANAGE_TRIPS', 'MANAGE_FLEET', 'CHECK_IN', 'VIEW_REPORTS'],
  CASHIER: ['CHECK_IN', 'VIEW_FINANCE'],
  CONDUCTOR: ['CHECK_IN'],
  DRIVER: [],
};
