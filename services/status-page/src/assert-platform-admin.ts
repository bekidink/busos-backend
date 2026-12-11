import type { AuthUser } from '@busos/common';
import { forbidden } from '@busos/common';

/**
 * Gate for the platform-only admin surface (/status-page/admin/...). Deliberately a manual
 * check rather than `@Roles()`: a platform admin is tenant-less (no membership, no tenant
 * role), and `@Roles()` with no role set on the caller would just fall through to "any
 * authenticated staff user".
 *
 * Checks `isSuperAdmin && !tenantId`, not `isSuperAdmin` alone: a super-admin who is ALSO a
 * real tenant's member (e.g. the smoke-test account, logged in against a real tenant) still
 * carries `isSuperAdmin: true` on their session, but that session is scoped to their own
 * tenant and must not be treated as a tenant-less platform session - same convention as
 * services/platform-billing/src/assert-platform-admin.ts, services/identity's platform
 * controller, services/support and services/compliance.
 */
export function assertPlatformAdmin(user: AuthUser): void {
  if (!user.isSuperAdmin || user.tenantId) throw forbidden('This action is restricted to platform administrators.');
}
