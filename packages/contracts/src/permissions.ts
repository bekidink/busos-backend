/** Staff roles within a tenant (operator company). A superadmin JWT claim bypasses these entirely. */
export const MEMBERSHIP_ROLES = ['OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR', 'DRIVER'] as const;

export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

/** Tenant-less platform/admin-staff roles (support, finance, KYC review, billing, super-admin).
 * Independent of a tenant `MembershipRole` - a user can hold a platform role with no tenant
 * membership at all. See services/identity/src/platform for the catalog and assignment endpoints. */
export const PLATFORM_ROLES = [
  'PLATFORM_SUPER_ADMIN',
  'PLATFORM_SUPPORT',
  'PLATFORM_FINANCE',
  'PLATFORM_KYC_REVIEWER',
  'PLATFORM_BILLING',
] as const;

export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const INTERNAL_AUDIENCE = 'busos-internal';
