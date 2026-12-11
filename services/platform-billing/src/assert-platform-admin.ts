import type { AuthUser } from '@busos/common';
import { forbidden } from '@busos/common';

/**
 * Gate for platform-only routes. Deliberately a manual check rather than
 * `@Roles()`: a platform admin is tenant-less (no membership, no tenant
 * role), and `@Roles()` with no role set on the caller would just fall
 * through to "any authenticated staff user" - the same reasoning
 * services/identity's tenancy controller uses for its own super-admin
 * routes.
 *
 * Checks `isSuperAdmin && !tenantId`, not `isSuperAdmin` alone: a
 * super-admin who is ALSO a real tenant's member (logged in against that
 * tenant, e.g. via a tenant-slug login) still carries `isSuperAdmin: true`
 * on their session, but that session is scoped to their own tenant and must
 * not be treated as a tenant-less platform session - see this service's
 * other `isSuperAdmin && !tenantId` call sites across the repo (e.g.
 * services/support, services/compliance, services/identity's sessions
 * service) for the same convention.
 */
export function assertPlatformAdmin(user: AuthUser): void {
  if (!user.isSuperAdmin || user.tenantId) throw forbidden('This action is restricted to platform administrators.');
}
