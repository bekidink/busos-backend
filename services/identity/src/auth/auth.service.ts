import { randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { conflict, decodeBase64, notFound, REDIS, revokedSessionKey } from '@busos/common';
import type { Redis } from 'ioredis';
import * as argon2 from 'argon2';

import { env } from '../config.js';
import { PrismaService } from '../prisma.service.js';
import type { GuestSessionDto, LoginDto, ProvisionTenantDto } from './auth.dto.js';
import { hashSecret, issueRefreshToken, parseRefreshToken } from './refresh-token.js';
import { TokenSigner } from './token-signer.js';

/** A URL-safe, human-handoff-friendly one-time password for an admin-provisioned account. */
function generateTemporaryPassword(): string {
  return randomBytes(9).toString('base64url'); // 12 chars, well above the 8-char minimum elsewhere
}

@Injectable()
export class AuthService {
  private readonly signer = new TokenSigner(decodeBase64(env.JWT_PRIVATE_KEY), env.JWT_ISSUER, env.JWT_AUDIENCE);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /**
   * Admin-provisioned tenant onboarding (replaces the old public self-service registration -
   * see `AuthController.registerTenant` / `PlatformController.provisionTenant`, both gated on
   * a tenant-less super-admin session). Creates the tenant + OWNER user exactly as the old
   * self-service flow did, but issues the owner a random temporary password instead of logging
   * the caller in as them, and returns it once so the admin can hand it off.
   */
  async provisionTenant(dto: ProvisionTenantDto) {
    const existingTenant = await this.prisma.tenant.findUnique({ where: { slug: dto.tenantSlug } });
    if (existingTenant) throw conflict('tenant_slug_taken', 'That tenant slug is already taken.');

    const existingUser = await this.prisma.user.findFirst({
      where: { OR: [{ email: dto.email }, ...(dto.phone ? [{ phone: dto.phone }] : [])] },
    });
    if (existingUser) throw conflict('account_exists', 'An account with that email or phone already exists.');

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await argon2.hash(temporaryPassword);

    const { tenant, user, membership } = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { name: dto.tenantName, slug: dto.tenantSlug, status: 'SANDBOX' },
      });
      const user = await tx.user.create({
        data: { email: dto.email, phone: dto.phone, fullName: dto.fullName, passwordHash },
      });
      const membership = await tx.membership.create({
        data: { tenantId: tenant.id, userId: user.id, role: 'OWNER' },
      });
      return { tenant, user, membership };
    });

    return {
      tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, status: tenant.status },
      owner: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone, role: membership.role },
      temporaryPassword,
    };
  }

  async login(dto: LoginDto, userAgent?: string) {
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: dto.identifier }, { phone: dto.identifier }] },
      include: { memberships: { include: { tenant: true } } },
    });
    if (!user) throw new UnauthorizedException('Invalid credentials.');

    const passwordValid = await argon2.verify(user.passwordHash, dto.password);
    if (!passwordValid) throw new UnauthorizedException('Invalid credentials.');

    if (user.isSuperAdmin && !dto.tenantSlug) {
      return this.issueSession(user.id, user.fullName, null, null, null, true, userAgent);
    }

    const activeMemberships = user.memberships.filter((m) => m.status === 'ACTIVE');
    const membership = dto.tenantSlug
      ? activeMemberships.find((m) => m.tenant.slug === dto.tenantSlug)
      : activeMemberships[0];

    if (!membership) throw new UnauthorizedException('No active membership found for this account.');

    return this.issueSession(
      user.id,
      user.fullName,
      membership.tenantId,
      membership.role,
      membership.branchId,
      user.isSuperAdmin,
      userAgent,
    );
  }

  /**
   * Google OAuth callback: matches an EXISTING user by email and issues a normal session the
   * same way `login()` does - social login never auto-creates an account. Mirrors `login()`'s
   * tenant-resolution logic exactly, minus the password check (Google already proved identity).
   */
  async loginWithGoogle(email: string, userAgent?: string) {
    const user = await this.prisma.user.findFirst({
      where: { email },
      include: { memberships: { include: { tenant: true } } },
    });
    if (!user) {
      throw notFound('No BusOS account for this Google email — ask a platform admin to provision one');
    }

    if (user.isSuperAdmin) {
      return this.issueSession(user.id, user.fullName, null, null, null, true, userAgent);
    }

    const activeMemberships = user.memberships.filter((m) => m.status === 'ACTIVE');
    const membership = activeMemberships[0];
    if (!membership) throw new UnauthorizedException('No active membership found for this account.');

    return this.issueSession(
      user.id,
      user.fullName,
      membership.tenantId,
      membership.role,
      membership.branchId,
      user.isSuperAdmin,
      userAgent,
    );
  }

  async refresh(refreshToken: string) {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) throw new UnauthorizedException('Malformed refresh token.');

    const session = await this.prisma.session.findUnique({ where: { id: parsed.sessionId }, include: { user: true } });
    if (!session || session.revokedAt || session.expiresAt < new Date() || session.tokenHash !== hashSecret(parsed.secret)) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    const membership = session.tenantId
      ? await this.prisma.membership.findUnique({ where: { tenantId_userId: { tenantId: session.tenantId, userId: session.userId } } })
      : null;
    if (session.tenantId && (!membership || membership.status !== 'ACTIVE')) {
      throw new UnauthorizedException('This membership is no longer active.');
    }

    const { token, tokenHash } = issueRefreshToken(session.id);
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    await this.prisma.session.update({ where: { id: session.id }, data: { tokenHash, expiresAt, lastSeenAt: new Date() } });

    const accessToken = await this.signer.signUserToken(
      {
        userId: session.userId,
        sessionId: session.id,
        tenantId: session.tenantId,
        role: membership?.role ?? null,
        branchId: membership?.branchId ?? null,
        isSuperAdmin: session.user.isSuperAdmin,
      },
      env.ACCESS_TOKEN_TTL_SECONDS,
    );

    return { accessToken, refreshToken: token, expiresIn: env.ACCESS_TOKEN_TTL_SECONDS };
  }

  async logout(sessionId: string) {
    const session = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!session || session.revokedAt) return { ok: true };
    await this.prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
    const remainingMs = Math.max(session.expiresAt.getTime() - Date.now(), 0);
    await this.redis.set(revokedSessionKey(sessionId), '1', 'PX', Math.max(remainingMs, 1000));
    return { ok: true };
  }

  async issueServiceToken(clientId: string) {
    return this.signer.signServiceToken(clientId, env.SERVICE_TOKEN_TTL_SECONDS);
  }

  /** A short-lived, tenant-scoped session for a passenger using the public booking site - no account needed. */
  async guestSession(dto: GuestSessionDto) {
    const tenant = await this.prisma.tenant.findUnique({ where: { slug: dto.tenantSlug } });
    if (!tenant) throw notFound('Tenant');
    const accessToken = await this.signer.signGuestToken(tenant.id, env.GUEST_TOKEN_TTL_SECONDS);
    return {
      accessToken,
      expiresIn: env.GUEST_TOKEN_TTL_SECONDS,
      tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, timezone: tenant.timezone },
    };
  }

  /**
   * Public wrapper around `issueSession` for other in-service login paths that have already
   * authenticated the user some other way (e.g. `SsoAuthService`'s OIDC callback, mirroring how
   * `loginWithGoogle` reuses it after Google's OAuth round-trip) and just need the exact same
   * session/JWT issuance `login()` itself uses. Does not change `login()`'s own behavior.
   */
  async issueSessionForSso(
    userId: string,
    fullName: string,
    tenantId: string | null,
    role: import('@busos/contracts').MembershipRole | null,
    branchId: string | null,
    isSuperAdmin: boolean,
    userAgent?: string,
  ) {
    return this.issueSession(userId, fullName, tenantId, role, branchId, isSuperAdmin, userAgent);
  }

  private async issueSession(
    userId: string,
    fullName: string,
    tenantId: string | null,
    role: import('@busos/contracts').MembershipRole | null,
    branchId: string | null,
    isSuperAdmin: boolean,
    userAgent?: string,
  ) {
    const sessionId = randomUUID();
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    const { token, tokenHash } = issueRefreshToken(sessionId);
    const now = new Date();

    await this.prisma.session.create({
      data: { id: sessionId, userId, tenantId, tokenHash, expiresAt, userAgent, lastSeenAt: now },
    });

    const accessToken = await this.signer.signUserToken(
      { userId, sessionId, tenantId, role, branchId, isSuperAdmin },
      env.ACCESS_TOKEN_TTL_SECONDS,
    );

    return {
      accessToken,
      refreshToken: token,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      user: { id: userId, fullName, tenantId, role, branchId, isSuperAdmin },
    };
  }
}
