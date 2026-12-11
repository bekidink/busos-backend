import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { ParcelService } from './parcel.service.js';
import {
  BookParcelDto,
  CreateParcelClaimDto,
  LogCustodyEventDto,
  SetRestrictedItemCheckDto,
  UpdateParcelClaimDto,
  UpdateParcelStatusDto,
} from './parcel.dto.js';

@ApiBearerAuth()
@ApiTags('parcel')
@Controller('parcels')
export class ParcelController {
  constructor(private readonly parcelService: ParcelService) {}

  @Post()
  bookParcel(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: BookParcelDto) {
    return this.parcelService.bookParcel(tenantId, user.userId, dto);
  }

  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('tripId') tripId?: string,
    @Query('status') status?: 'BOOKED' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED',
    @Query('trackingCode') trackingCode?: string,
  ) {
    return this.parcelService.list(tenantId, { tripId, status, trackingCode });
  }

  // `claims` (bare, tenant-wide) is declared ahead of `:parcelId` below so Nest/Express
  // matches this literal segment first - otherwise `:parcelId` would swallow it.
  @Get('claims')
  listClaims(
    @CurrentTenantId() tenantId: string,
    @Query('status') status?: 'OPEN' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SETTLED',
  ) {
    return this.parcelService.listClaims(tenantId, { status });
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CONDUCTOR')
  @Patch('claims/:claimId')
  updateClaim(@CurrentTenantId() tenantId: string, @Param('claimId') claimId: string, @Body() dto: UpdateParcelClaimDto) {
    return this.parcelService.updateClaim(tenantId, claimId, dto);
  }

  @Get(':parcelId')
  getParcel(@CurrentTenantId() tenantId: string, @Param('parcelId') parcelId: string) {
    return this.parcelService.getParcel(tenantId, parcelId);
  }

  @Patch(':parcelId/status')
  updateStatus(@CurrentTenantId() tenantId: string, @Param('parcelId') parcelId: string, @Body() dto: UpdateParcelStatusDto) {
    return this.parcelService.updateStatus(tenantId, parcelId, dto.status);
  }

  // ---- Custody-chain / handover history ----

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CONDUCTOR')
  @Post(':parcelId/custody-events')
  logCustodyEvent(
    @CurrentTenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('parcelId') parcelId: string,
    @Body() dto: LogCustodyEventDto,
  ) {
    return this.parcelService.logCustodyEvent(tenantId, parcelId, user.userId, dto);
  }

  @Get(':parcelId/custody-events')
  listCustodyEvents(@CurrentTenantId() tenantId: string, @Param('parcelId') parcelId: string) {
    return this.parcelService.listCustodyEvents(tenantId, parcelId);
  }

  // ---- Restricted-item check ----

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CONDUCTOR')
  @Patch(':parcelId/restricted-item-check')
  setRestrictedItemCheck(
    @CurrentTenantId() tenantId: string,
    @Param('parcelId') parcelId: string,
    @Body() dto: SetRestrictedItemCheckDto,
  ) {
    return this.parcelService.setRestrictedItemCheck(tenantId, parcelId, dto);
  }

  // ---- Claims / settlement ----

  /** Guest-reportable, same `@AllowGuest()` pattern as SupportController.createGuestTicket
   * and BookingController.submitReview - a claimant need not hold any account; the guest
   * token is tenant-scoped (so `@CurrentTenantId()` still resolves), and knowledge of the
   * parcelId (handed back via the tracking code at booking time) stands in for ownership. */
  @AllowGuest()
  @Post(':parcelId/claims')
  fileClaim(@CurrentTenantId() tenantId: string, @Param('parcelId') parcelId: string, @Body() dto: CreateParcelClaimDto) {
    return this.parcelService.fileClaim(tenantId, parcelId, dto);
  }

  @Get(':parcelId/claims')
  listClaimsForParcel(@CurrentTenantId() tenantId: string, @Param('parcelId') parcelId: string) {
    return this.parcelService.listClaimsForParcel(tenantId, parcelId);
  }
}
