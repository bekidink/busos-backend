import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '@busos/common';
import type { Request } from 'express';

import { KycService } from './kyc.service.js';
import { DecisionDto, ListSubmissionsQueryDto } from './kyc.dto.js';

// ---- Platform/super-admin: cross-tenant KYC review, no @CurrentTenantId() - a platform
// admin may have no tenant membership at all, and these operate across every tenant by
// design. Gated by manually checking isSuperAdmin in KycService (see assertPlatformAdmin)
// rather than @Roles(), since @Roles() with no tenant role set would just fall through to
// "any authenticated staff user" (same reasoning identity's tenancy module uses for its
// own platform routes). Mounted at a new `platform-kyc` top-level prefix (NOT
// `platform/kyc` - that would be shadowed by platform-billing's catch-all
// `/api/v1/platform` entry, declared earlier in the route table and matching first) -
// see the additive routing entry in packages/contracts/src/modules.ts.
@ApiBearerAuth()
@ApiTags('platform-kyc')
@Controller('platform-kyc/submissions')
export class PlatformKycController {
  constructor(private readonly kycService: KycService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Req() req: Request, @Query() query: ListSubmissionsQueryDto) {
    this.kycService.assertPlatformAdmin(user);
    return this.kycService.listForReview(query, req.headers.authorization);
  }

  @Post(':id/claim')
  claim(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.kycService.assertPlatformAdmin(user);
    return this.kycService.claim(user.userId, id);
  }

  @Post(':id/decision')
  decide(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DecisionDto) {
    this.kycService.assertPlatformAdmin(user);
    return this.kycService.decide(user.userId, id, dto);
  }
}
