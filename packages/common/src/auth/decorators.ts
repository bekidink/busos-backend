import { createParamDecorator, type ExecutionContext, ForbiddenException, SetMetadata } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import type { MembershipRole } from '@busos/contracts';

import type { AuthUser, ServiceCaller } from './token-verifier.js';

export const IS_PUBLIC_KEY = 'busos:public';
export const INTERNAL_CALLERS_KEY = 'busos:internal-callers';
export const ROLES_KEY = 'busos:roles';
export const ALLOW_GUEST_KEY = 'busos:allow-guest';

/** Opts a route out of the global AuthGuard. Everything is authenticated by default. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Marks a route as service-to-service only: it requires a service token (user
 * tokens are rejected), optionally from specific services. Keep these under
 * `internal/` so the gateway never exposes them.
 */
export const Internal = (...allowedServices: string[]) => {
  const setMeta = SetMetadata(INTERNAL_CALLERS_KEY, allowedServices);
  return (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
    setMeta(target, key as string, descriptor as PropertyDescriptor);
    if (descriptor) ApiExcludeEndpoint()(target, key as string, descriptor);
  };
};

/** Restricts a route to specific tenant staff roles (superadmin always passes). */
export const Roles = (...roles: MembershipRole[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Opts a route in to guest (passenger self-service) tokens, bypassing any
 * `@Roles` check for them. Every other route rejects a guest token outright,
 * even one with no `@Roles` at all - guests are allow-listed, never
 * implicitly admitted the way "any staff role" reads are.
 */
export const AllowGuest = () => SetMetadata(ALLOW_GUEST_KEY, true);

/** The authenticated user resolved by AuthGuard. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);

/** The calling service on @Internal() routes. */
export const CallingService = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): ServiceCaller => ctx.switchToHttp().getRequest().service,
);

/** The caller's tenant, read off the verified JWT — never trust a client-supplied tenantId. */
export const CurrentTenantId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const user = ctx.switchToHttp().getRequest().user as AuthUser | undefined;
  if (!user?.tenantId) {
    throw new ForbiddenException('This action requires an active tenant membership.');
  }
  return user.tenantId;
});
