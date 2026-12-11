import { randomUUID } from 'node:crypto';

import { INTERNAL_AUDIENCE, type MembershipRole } from '@busos/contracts';
import { type CryptoKey, importPKCS8, SignJWT } from 'jose';

export interface UserTokenClaims {
  userId: string;
  sessionId: string;
  tenantId: string | null;
  role: MembershipRole | null;
  branchId: string | null;
  isSuperAdmin: boolean;
}

export class TokenSigner {
  private key: Promise<CryptoKey> | null = null;

  constructor(
    private readonly privateKeyPem: string,
    private readonly issuer: string,
    private readonly audience: string,
  ) {}

  private async signingKey(): Promise<CryptoKey> {
    this.key ??= importPKCS8(this.privateKeyPem, 'RS256');
    return this.key;
  }

  async signUserToken(claims: UserTokenClaims, ttlSeconds: number): Promise<string> {
    const key = await this.signingKey();
    return new SignJWT({
      sid: claims.sessionId,
      tenantId: claims.tenantId ?? undefined,
      role: claims.role ?? undefined,
      branchId: claims.branchId ?? undefined,
      isSuperAdmin: claims.isSuperAdmin,
      typ: 'user',
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(claims.userId)
      .setIssuer(this.issuer)
      .setAudience(this.audience)
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .sign(key);
  }

  /** A passenger self-service session: tenant-scoped, no staff role, no persisted Session row to revoke. */
  async signGuestToken(tenantId: string, ttlSeconds: number): Promise<string> {
    const key = await this.signingKey();
    return new SignJWT({ sid: randomUUID(), tenantId, typ: 'guest' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(`guest:${randomUUID()}`)
      .setIssuer(this.issuer)
      .setAudience(this.audience)
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .sign(key);
  }

  async signServiceToken(serviceName: string, ttlSeconds: number): Promise<string> {
    const key = await this.signingKey();
    return new SignJWT({ typ: 'service' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(`svc:${serviceName}`)
      .setIssuer(this.issuer)
      .setAudience(INTERNAL_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .sign(key);
  }
}
