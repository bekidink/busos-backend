import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { LostPropertyService } from './lost-property.service.js';
import { ClaimLostPropertyDto, CreateLostPropertyReportDto, type LostPropertyStatusValue } from './lost-property.dto.js';

@ApiBearerAuth()
@ApiTags('lost-property')
@Controller('lost-property')
export class LostPropertyController {
  constructor(private readonly lostPropertyService: LostPropertyService) {}

  /** Guest-reportable, same pattern as support tickets/no-show reports. */
  @AllowGuest()
  @Post()
  create(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateLostPropertyReportDto) {
    return this.lostPropertyService.create(tenantId, user, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Get()
  list(@CurrentTenantId() tenantId: string, @Query('status') status?: LostPropertyStatusValue) {
    return this.lostPropertyService.list(tenantId, { status });
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Patch(':id/claim')
  claim(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: ClaimLostPropertyDto) {
    return this.lostPropertyService.claim(tenantId, id, dto);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Patch(':id/dispose')
  dispose(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.lostPropertyService.dispose(tenantId, id);
  }
}
