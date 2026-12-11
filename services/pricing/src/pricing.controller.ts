import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, Roles } from '@busos/common';

import { PricingService } from './pricing.service.js';
import { CreateFareModifierDto, CreateFareRuleDto, CreatePromoCodeDto, UpdateFareModifierDto } from './pricing.dto.js';

@ApiBearerAuth()
@ApiTags('pricing')
@Controller()
export class PricingController {
  constructor(private readonly pricingService: PricingService) {}

  @Roles('OWNER', 'ADMIN')
  @Post('fare-rules')
  createFareRule(@CurrentTenantId() tenantId: string, @Body() dto: CreateFareRuleDto) {
    return this.pricingService.createFareRule(tenantId, dto);
  }

  @Get('fare-rules')
  listFareRules(@CurrentTenantId() tenantId: string) {
    return this.pricingService.listFareRules(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('fare-rules/:fareRuleId/deactivate')
  deactivateFareRule(@CurrentTenantId() tenantId: string, @Param('fareRuleId') fareRuleId: string) {
    return this.pricingService.deactivateFareRule(tenantId, fareRuleId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('fare-modifiers')
  createFareModifier(@CurrentTenantId() tenantId: string, @Body() dto: CreateFareModifierDto) {
    return this.pricingService.createFareModifier(tenantId, dto);
  }

  @Get('fare-modifiers')
  listFareModifiers(@CurrentTenantId() tenantId: string, @Query('routeId') routeId?: string) {
    return this.pricingService.listFareModifiers(tenantId, routeId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('fare-modifiers/:fareModifierId')
  updateFareModifier(
    @CurrentTenantId() tenantId: string,
    @Param('fareModifierId') fareModifierId: string,
    @Body() dto: UpdateFareModifierDto,
  ) {
    return this.pricingService.updateFareModifier(tenantId, fareModifierId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete('fare-modifiers/:fareModifierId')
  deleteFareModifier(@CurrentTenantId() tenantId: string, @Param('fareModifierId') fareModifierId: string) {
    return this.pricingService.deleteFareModifier(tenantId, fareModifierId);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('promo-codes')
  createPromoCode(@CurrentTenantId() tenantId: string, @Body() dto: CreatePromoCodeDto) {
    return this.pricingService.createPromoCode(tenantId, dto);
  }

  @Get('promo-codes')
  listPromoCodes(@CurrentTenantId() tenantId: string, @Query('routeId') routeId?: string) {
    return this.pricingService.listPromoCodes(tenantId, routeId);
  }

  /** The public "current deals" list for the booking site - active, currently-valid codes only. */
  @AllowGuest()
  @Get('promo-codes/active')
  listActivePromoCodes(@CurrentTenantId() tenantId: string) {
    return this.pricingService.listActivePromoCodes(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('promo-codes/:promoCodeId/deactivate')
  deactivatePromoCode(@CurrentTenantId() tenantId: string, @Param('promoCodeId') promoCodeId: string) {
    return this.pricingService.deactivatePromoCode(tenantId, promoCodeId);
  }

  /** Preview only - never increments a promo code's redemption count. */
  @AllowGuest()
  @Get('quote')
  quote(
    @CurrentTenantId() tenantId: string,
    @Query('routeId') routeId: string,
    @Query('fromStopId') fromStopId: string,
    @Query('toStopId') toStopId: string,
    @Query('seatCount') seatCount: string,
    @Query('fallbackFareCentsPerSeat') fallbackFareCentsPerSeat: string,
    @Query('promoCode') promoCode?: string,
    @Query('travelDate') travelDate?: string,
  ) {
    return this.pricingService.quote(
      tenantId,
      {
        routeId,
        fromStopId,
        toStopId,
        seatCount: Number(seatCount),
        fallbackFareCentsPerSeat: Number(fallbackFareCentsPerSeat),
        promoCode,
        travelDate,
      },
      false,
    );
  }
}
