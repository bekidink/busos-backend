import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { BaggageService } from './baggage.service.js';
import { CheckInBaggageDto, UpdateBaggageStatusDto } from './baggage.dto.js';

@ApiBearerAuth()
@ApiTags('baggage')
@Controller('baggage')
export class BaggageController {
  constructor(private readonly baggageService: BaggageService) {}

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CONDUCTOR')
  @Post()
  checkIn(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CheckInBaggageDto) {
    return this.baggageService.checkIn(tenantId, user.userId, dto);
  }

  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('bookingId') bookingId?: string,
    @Query('tripId') tripId?: string,
    @Query('status') status?: 'CHECKED_IN' | 'LOADED' | 'UNLOADED' | 'CLAIMED' | 'LOST',
    @Query('tagNumber') tagNumber?: string,
  ) {
    return this.baggageService.list(tenantId, { bookingId, tripId, status, tagNumber });
  }

  /** Quick lookup for claim-desk scanning - by tag, not by internal id. */
  @Get('by-tag/:tagNumber')
  getByTag(@CurrentTenantId() tenantId: string, @Param('tagNumber') tagNumber: string) {
    return this.baggageService.getByTag(tenantId, tagNumber);
  }

  @Get(':baggageId')
  getBaggage(@CurrentTenantId() tenantId: string, @Param('baggageId') baggageId: string) {
    return this.baggageService.getBaggage(tenantId, baggageId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CONDUCTOR')
  @Patch(':baggageId/status')
  updateStatus(
    @CurrentTenantId() tenantId: string,
    @Param('baggageId') baggageId: string,
    @Body() dto: UpdateBaggageStatusDto,
  ) {
    return this.baggageService.updateStatus(tenantId, baggageId, dto.status);
  }
}
