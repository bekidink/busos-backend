import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { KycService } from './kyc.service.js';
import { AddEvidenceDto, CreateSubjectDto, ReviewSubjectDto } from './kyc.dto.js';

@ApiBearerAuth()
@ApiTags('kyc')
@Controller('subjects')
export class KycController {
  constructor(private readonly kycService: KycService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  createSubject(@CurrentTenantId() tenantId: string, @Body() dto: CreateSubjectDto) {
    return this.kycService.createSubject(tenantId, dto);
  }

  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('subjectType') subjectType?: 'OPERATOR_STAFF' | 'CREW' | 'VEHICLE_OWNER',
    @Query('status') status?: 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'NEEDS_MORE_INFO',
  ) {
    return this.kycService.list(tenantId, { subjectType, status });
  }

  @Get(':subjectId')
  getSubject(@CurrentTenantId() tenantId: string, @Param('subjectId') subjectId: string) {
    return this.kycService.getSubject(tenantId, subjectId);
  }

  @Post(':subjectId/consent')
  giveConsent(@CurrentTenantId() tenantId: string, @Param('subjectId') subjectId: string) {
    return this.kycService.giveConsent(tenantId, subjectId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post(':subjectId/evidence')
  addEvidence(@CurrentTenantId() tenantId: string, @Param('subjectId') subjectId: string, @Body() dto: AddEvidenceDto) {
    return this.kycService.addEvidence(tenantId, subjectId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':subjectId/review')
  review(
    @CurrentTenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('subjectId') subjectId: string,
    @Body() dto: ReviewSubjectDto,
  ) {
    return this.kycService.review(tenantId, subjectId, user.userId, dto);
  }
}
