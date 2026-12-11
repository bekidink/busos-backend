import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { badRequest, forbidden, notFound } from '@busos/common';
import * as argon2 from 'argon2';
import { decodeJwt, type JWTPayload } from 'jose';

import { AuthService } from '../auth/auth.service.js';
import { env } from '../config.js';
import { PrismaService } from '../prisma.service.js';
import { issueSsoState, verifySsoState } from './sso-state.js';

type SsoLoginAttemptOutcome = 'INITIATED' | 'SUCCEEDED' | 'FAILED_DOMAIN_MISMATCH' | 'FAILED_PROVIDER_ERROR';

/** Default role granted to a just-in-time-provisioned SSO account. Deliberately the lowest
 * privileged tenant role (not OWNER/ADMIN) - a tenant admin who wants JIT-provisioned staff to
 * land with a different role can promote them afterwards via the existing memberships endpoints;
 * adding a per-provider configurable default role was out of scope for this change. */
const JIT_PROVISION_ROLE = 'DISPATCHER';

interface OidcTokenResponse {
  id_token?: string;
  access_token?: string;
  token_type?: string;
  expires_in?: number;
}

interface OidcIdTokenClaims extends JWTPayload {
  email?: string;
  email_verified?: boolean;
  name?: string;
}

@Injectable()
export class SsoAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  /**
   * Step 1 of the OIDC authorization-code flow: resolve the tenant+provider from the URL, record
   * an `INITIATED` audit row, and build the `{issuerUrl}/authorize?...` redirect. The controller
   * issues the actual 302.
   */
  async beginLogin(tenantSlug: string, providerId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { slug: tenantSlug } });
    if (!tenant) throw notFound('Tenant');

    const provider = await this.prisma.ssoProvider.findFirst({
      where: { id: providerId, tenantId: tenant.id, isActive: true },
    });
    if (!provider) throw notFound('SSO provider');

    const attempt = await this.prisma.ssoLoginAttempt.create({
      data: { tenantId: tenant.id, ssoProviderId: provider.id, outcome: 'INITIATED' },
    });

    const state = issueSsoState({ attemptId: attempt.id, tenantId: tenant.id, providerId: provider.id });

    const authorizeUrl = new URL(`${stripTrailingSlash(provider.issuerUrl)}/authorize`);
    authorizeUrl.searchParams.set('client_id', provider.clientId);
    authorizeUrl.searchParams.set('redirect_uri', env.SSO_CALLBACK_URL);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('scope', 'openid email profile');
    authorizeUrl.searchParams.set('state', state);

    return authorizeUrl.toString();
  }

  /**
   * Step 2: the IdP's redirect back to us with `?code=&state=`. Validates `state`, exchanges
   * `code` for tokens at the provider's token endpoint, decodes the ID token, checks the email
   * domain against the provider's `autoProvisionDomain`, then either logs in a matching existing
   * member or just-in-time-provisions a new one - issuing a session via the exact same
   * `AuthService` mechanism the password-login path uses.
   *
   * NOTE ON ID-TOKEN TRUST: this decodes the ID token's claims (`decodeJwt`) without verifying its
   * signature against the IdP's JWKS. There is no real external IdP reachable in this environment
   * to validate a full discovery+JWKS round-trip against, so that verification step is left as a
   * documented gap rather than built against nothing - see the task description this was built
   * against. A production deployment MUST verify the ID token's signature (e.g. `jose`'s
   * `createRemoteJWKSet(new URL(`${issuerUrl}/.well-known/jwks.json`))` + `jwtVerify`) before
   * trusting any claim on it. Everything else below (token exchange, domain check, existing-user
   * lookup, JIT provisioning, session issuance) is real, runnable logic.
   */
  async handleCallback(code: string, state: string, userAgent?: string) {
    const parsedState = verifySsoState(state);
    if (!parsedState) throw forbidden('Invalid or expired SSO login link.');
    const { attemptId, tenantId, providerId } = parsedState;

    const attempt = await this.prisma.ssoLoginAttempt.findUnique({ where: { id: attemptId } });
    if (!attempt || attempt.tenantId !== tenantId || attempt.ssoProviderId !== providerId || attempt.outcome !== 'INITIATED') {
      throw forbidden('This SSO login link has already been used or is invalid.');
    }

    const provider = await this.prisma.ssoProvider.findFirst({ where: { id: providerId, tenantId, isActive: true } });
    if (!provider) {
      await this.finishAttempt(attemptId, 'FAILED_PROVIDER_ERROR', null, 'SSO provider not found or deactivated.');
      throw notFound('SSO provider');
    }

    let tokenResponse: OidcTokenResponse;
    try {
      const tokenRes = await fetch(`${stripTrailingSlash(provider.issuerUrl)}/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: env.SSO_CALLBACK_URL,
          client_id: provider.clientId,
          client_secret: provider.clientSecret,
        }),
      });
      if (!tokenRes.ok) throw new Error(`token endpoint responded with ${tokenRes.status}`);
      tokenResponse = (await tokenRes.json()) as OidcTokenResponse;
    } catch (err) {
      await this.finishAttempt(
        attemptId,
        'FAILED_PROVIDER_ERROR',
        null,
        `Token exchange failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw badRequest('sso_token_exchange_failed', 'Could not exchange the authorization code with the identity provider.');
    }

    if (!tokenResponse.id_token) {
      await this.finishAttempt(attemptId, 'FAILED_PROVIDER_ERROR', null, 'Token response did not include an id_token.');
      throw badRequest('sso_missing_id_token', 'The identity provider did not return an ID token.');
    }

    let claims: OidcIdTokenClaims;
    try {
      claims = decodeJwt(tokenResponse.id_token) as OidcIdTokenClaims;
    } catch {
      await this.finishAttempt(attemptId, 'FAILED_PROVIDER_ERROR', null, 'Could not decode the returned ID token.');
      throw badRequest('sso_invalid_id_token', 'The identity provider returned an unreadable ID token.');
    }

    const email = claims.email?.toLowerCase();
    if (!email || claims.email_verified !== true) {
      await this.finishAttempt(attemptId, 'FAILED_PROVIDER_ERROR', email ?? null, 'ID token missing a verified email claim.');
      throw forbidden('The identity provider did not confirm a verified email address.');
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      include: { memberships: { where: { tenantId } } },
    });
    const existingMembership = existingUser?.memberships.find((m) => m.status === 'ACTIVE');

    if (existingMembership && existingUser) {
      const closed = await this.finishAttempt(attemptId, 'SUCCEEDED', email, 'Logged in an existing member.');
      if (!closed) throw forbidden('This SSO login link has already been used.');
      return this.authService.issueSessionForSso(
        existingUser.id,
        existingUser.fullName,
        tenantId,
        existingMembership.role,
        existingMembership.branchId,
        existingUser.isSuperAdmin,
        userAgent,
      );
    }

    // No existing active membership in this tenant - only eligible for JIT provisioning if the
    // verified email's domain is explicitly allow-listed by this provider.
    const domain = email.split('@')[1];
    if (!provider.autoProvisionDomain || domain !== provider.autoProvisionDomain.toLowerCase()) {
      await this.finishAttempt(
        attemptId,
        'FAILED_DOMAIN_MISMATCH',
        email,
        `Email domain "${domain ?? ''}" is not allow-listed for auto-provisioning on this provider.`,
      );
      throw forbidden('Your organization has not enabled sign-in for this email address.');
    }

    const { user, membership } = await this.prisma.$transaction(async (tx) => {
      // The user may already exist globally (e.g. a passenger/guest account, or membership in
      // another tenant) just not yet a member of *this* tenant - reuse that account rather than
      // violating the unique constraint on `User.email`.
      const user =
        existingUser ??
        (await tx.user.create({
          data: {
            email,
            fullName: claims.name ?? email,
            // SSO-provisioned accounts never log in with a password - store an unusable random
            // hash (same "shown nowhere, usable nowhere" pattern as other generated secrets in
            // this codebase, e.g. `AuthService.generateTemporaryPassword`), not a null/empty
            // value, since `passwordHash` is a required column.
            passwordHash: await argon2.hash(randomBytes(32).toString('base64url')),
          },
        }));

      const membership = await tx.membership.create({
        data: { tenantId, userId: user.id, role: JIT_PROVISION_ROLE },
      });

      return { user, membership };
    });

    const closed = await this.finishAttempt(attemptId, 'SUCCEEDED', email, 'Just-in-time provisioned a new account.');
    if (!closed) throw forbidden('This SSO login link has already been used.');

    return this.authService.issueSessionForSso(
      user.id,
      user.fullName,
      tenantId,
      membership.role,
      null,
      user.isSuperAdmin,
      userAgent,
    );
  }

  /**
   * Atomically flips the attempt from INITIATED to a terminal outcome. The `where: { outcome:
   * 'INITIATED' }` makes this the actual replay guard (see `sso-state.ts`'s doc comment): if two
   * requests race to close the same attempt, only one `updateMany` call can match a row still in
   * INITIATED, so only one returns `count === 1`. Returns false if the attempt was already closed.
   */
  private async finishAttempt(
    attemptId: string,
    outcome: SsoLoginAttemptOutcome,
    email: string | null,
    detail: string,
  ): Promise<boolean> {
    const result = await this.prisma.ssoLoginAttempt.updateMany({
      where: { id: attemptId, outcome: 'INITIATED' },
      data: { outcome, detail, ...(email ? { email } : {}) },
    });
    return result.count === 1;
  }
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}
