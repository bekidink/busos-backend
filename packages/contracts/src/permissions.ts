/** Staff roles within a tenant (operator company). A superadmin JWT claim bypasses these entirely. */
export const MEMBERSHIP_ROLES = ['OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR', 'DRIVER'] as const;

export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export const INTERNAL_AUDIENCE = 'busos-internal';
