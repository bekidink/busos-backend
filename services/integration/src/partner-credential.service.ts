import { createHash, randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import type { CreatePartnerCredentialDto } from './partner-credential.dto.js';
import { PrismaService } from './prisma.service.js';

/** 32 random bytes, base64url-encoded - plenty of entropy for a bearer API key. */
const API_KEY_BYTES = 32;
const API_KEY_PREFIX_LENGTH = 8;

/** sha256 of the raw key. This is a one-way lookup hash for API-key *verification* (exact-match
 * against a high-entropy, machine-generated secret), not password storage - a salted/slow hash
 * (bcrypt/argon2) is unneeded and would make the verify-on-every-request lookup needlessly slow. */
function hashApiKey(rawKey: string): string {
  return createHash('sha256').update(rawKey).digest('hex');
}

export interface VerifyResult {
  valid: boolean;
  tenantId?: string;
  scopes?: string[];
}

/** Never includes apiKeyHash - every read-back of a credential (list, revoke) stays hash-free. */
const SAFE_SELECT = {
  id: true,
  partnerName: true,
  apiKeyPrefix: true,
  scopes: true,
  status: true,
  createdAt: true,
  revokedAt: true,
  lastUsedAt: true,
} as const;

@Injectable()
export class PartnerCredentialService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Generates a new raw API key and stores only its hash + prefix. The raw key is returned here,
   * in the creation response, and nowhere else ever again - standard "shown once" API-key UX.
   */
  async create(tenantId: string, dto: CreatePartnerCredentialDto) {
    const rawKey = randomBytes(API_KEY_BYTES).toString('base64url');
    const apiKeyHash = hashApiKey(rawKey);
    const apiKeyPrefix = rawKey.slice(0, API_KEY_PREFIX_LENGTH);

    const credential = await this.prisma.partnerCredential.create({
      data: { tenantId, partnerName: dto.partnerName, apiKeyHash, apiKeyPrefix, scopes: dto.scopes },
    });

    return {
      id: credential.id,
      partnerName: credential.partnerName,
      apiKeyPrefix: credential.apiKeyPrefix,
      scopes: credential.scopes,
      status: credential.status,
      createdAt: credential.createdAt,
      /** Shown once. Store it now - it cannot be retrieved again. */
      apiKey: rawKey,
    };
  }

  /** Never selects apiKeyHash - a listing only ever shows the prefix. */
  list(tenantId: string) {
    return this.prisma.partnerCredential.findMany({
      where: { tenantId },
      select: SAFE_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async revoke(tenantId: string, id: string) {
    const credential = await this.prisma.partnerCredential.findFirst({ where: { id, tenantId }, select: SAFE_SELECT });
    if (!credential) throw notFound('Partner credential');
    if (credential.status === 'REVOKED') return credential;

    return this.prisma.partnerCredential.update({
      where: { id },
      data: { status: 'REVOKED', revokedAt: new Date() },
      select: SAFE_SELECT,
    });
  }

  /**
   * Called by POST /partner-auth/verify (the gateway or another service verifying an inbound
   * partner request) - hashes the presented key and looks up a matching ACTIVE credential.
   * Updates lastUsedAt on a hit so staff can see which keys are actually in use.
   */
  async verify(apiKey: string): Promise<VerifyResult> {
    const apiKeyHash = hashApiKey(apiKey);
    const credential = await this.prisma.partnerCredential.findFirst({ where: { apiKeyHash, status: 'ACTIVE' } });
    if (!credential) return { valid: false };

    await this.prisma.partnerCredential.update({ where: { id: credential.id }, data: { lastUsedAt: new Date() } });

    return { valid: true, tenantId: credential.tenantId, scopes: credential.scopes };
  }
}
