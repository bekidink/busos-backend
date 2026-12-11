import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { CreateSsoProviderDto, UpdateSsoProviderDto } from './sso-provider.dto.js';
import { SsoProviderService } from './sso-provider.service.js';

/**
 * Tenant-admin configuration of enterprise SSO (OIDC federation) identity providers. Always
 * tenant-scoped, enterprise-only - gated `@Roles('OWNER', 'ADMIN')` like the rest of this
 * codebase's tenant-admin-only resources (e.g. `PartnerCredentialController`), not a bare
 * `isSuperAdmin` check (see this repo's staff-gating convention: a super-admin session with no
 * tenant membership has no `tenantId` to scope these rows to in the first place).
 *
 * `clientSecret` is write-only: it's accepted on create/update but never appears in any response
 * here (see `SsoProviderService`'s `SAFE_SELECT`).
 */
@ApiBearerAuth()
@ApiTags('sso-providers')
@Controller('sso-providers')
export class SsoProviderController {
  constructor(private readonly ssoProviders: SsoProviderService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreateSsoProviderDto) {
    return this.ssoProviders.create(tenantId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(@CurrentTenantId() tenantId: string) {
    return this.ssoProviders.list(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Get(':id')
  get(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.ssoProviders.get(tenantId, id);
  }

  /** Also covers activate/deactivate: PATCH `{ "isActive": false }` / `{ "isActive": true }`. */
  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateSsoProviderDto) {
    return this.ssoProviders.update(tenantId, id, dto);
  }
}
