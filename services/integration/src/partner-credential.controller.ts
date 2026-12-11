import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Internal, Roles } from '@busos/common';

import { CreatePartnerCredentialDto } from './partner-credential.dto.js';
import { PartnerCredentialService } from './partner-credential.service.js';
import { VerifyPartnerApiKeyDto } from './partner-auth.dto.js';

/**
 * Partner API-key issuance/revocation (PRD "developer platform" for external partners: travel
 * agencies, aggregators, corporate booking tools integrating against this system's API).
 */
@ApiBearerAuth()
@ApiTags('partner-credentials')
@Controller('partner-credentials')
export class PartnerCredentialController {
  constructor(private readonly partnerCredentials: PartnerCredentialService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreatePartnerCredentialDto) {
    return this.partnerCredentials.create(tenantId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(@CurrentTenantId() tenantId: string) {
    return this.partnerCredentials.list(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/revoke')
  revoke(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.partnerCredentials.revoke(tenantId, id);
  }
}

/**
 * Service-to-service API-key verification - meant to be called by the gateway or another service
 * on an incoming partner request (not wired into the gateway's actual proxy pipeline in this
 * change; see the service-level doc comment on PartnerCredentialService.verify).
 */
@ApiTags('partner-auth')
@Controller('partner-auth')
export class PartnerAuthController {
  constructor(private readonly partnerCredentials: PartnerCredentialService) {}

  @Internal()
  @Post('verify')
  verify(@Body() dto: VerifyPartnerApiKeyDto) {
    return this.partnerCredentials.verify(dto.apiKey);
  }
}
