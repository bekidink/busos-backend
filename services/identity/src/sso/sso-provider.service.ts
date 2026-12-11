import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from '../prisma.service.js';
import type { CreateSsoProviderDto, UpdateSsoProviderDto } from './sso-provider.dto.js';

/**
 * Never selects `clientSecret` - same write-only-field convention as
 * `PartnerCredentialService`'s `apiKeyHash` (see `partner-credential.service.ts`): every read-back
 * of a provider (list, get, the result of create/update) stays secret-free.
 */
const SAFE_SELECT = {
  id: true,
  tenantId: true,
  providerType: true,
  displayName: true,
  issuerUrl: true,
  clientId: true,
  isActive: true,
  autoProvisionDomain: true,
  createdAt: true,
} as const;

@Injectable()
export class SsoProviderService {
  constructor(private readonly prisma: PrismaService) {}

  create(tenantId: string, dto: CreateSsoProviderDto) {
    return this.prisma.ssoProvider.create({
      data: {
        tenantId,
        providerType: dto.providerType ?? 'oidc',
        displayName: dto.displayName,
        issuerUrl: dto.issuerUrl,
        clientId: dto.clientId,
        clientSecret: dto.clientSecret,
        isActive: dto.isActive ?? true,
        autoProvisionDomain: dto.autoProvisionDomain ?? null,
      },
      select: SAFE_SELECT,
    });
  }

  list(tenantId: string) {
    return this.prisma.ssoProvider.findMany({
      where: { tenantId },
      select: SAFE_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(tenantId: string, id: string) {
    const provider = await this.prisma.ssoProvider.findFirst({ where: { id, tenantId }, select: SAFE_SELECT });
    if (!provider) throw notFound('SSO provider');
    return provider;
  }

  /** Also how activate/deactivate works - PATCH `{ "isActive": false }` (no separate endpoint). */
  async update(tenantId: string, id: string, dto: UpdateSsoProviderDto) {
    await this.get(tenantId, id); // 404s if missing/not in this tenant before attempting the write

    return this.prisma.ssoProvider.update({
      where: { id },
      data: {
        ...(dto.providerType !== undefined ? { providerType: dto.providerType } : {}),
        ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
        ...(dto.issuerUrl !== undefined ? { issuerUrl: dto.issuerUrl } : {}),
        ...(dto.clientId !== undefined ? { clientId: dto.clientId } : {}),
        ...(dto.clientSecret !== undefined ? { clientSecret: dto.clientSecret } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.autoProvisionDomain !== undefined ? { autoProvisionDomain: dto.autoProvisionDomain } : {}),
      },
      select: SAFE_SELECT,
    });
  }
}
