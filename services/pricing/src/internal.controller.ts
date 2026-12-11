import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { PricingService } from './pricing.service.js';
import { CreateFareRuleDto, QuoteDto } from './pricing.dto.js';

@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly pricingService: PricingService) {}

  /** Booking's real quote call - consumes a promo code's redemption on success. */
  @Internal('booking')
  @Post('quote')
  quote(@Query('tenantId') tenantId: string, @Body() dto: QuoteDto) {
    return this.pricingService.quote(tenantId, dto, true);
  }

  // --- data-ops bulk import/export -------------------------------------
  // Additive only: these just call the same PricingService methods the existing public
  // 'fare-rules' routes in pricing.controller.ts already call (createFareRule, listFareRules) -
  // no existing endpoint or validation logic changes. They exist because the public routes
  // require a staff user token, which a service-to-service caller like data-ops never has -
  // only a service token, which @Internal() routes accept. createFareRule is pricing's existing
  // upsert-by-(tenantId,routeId) behavior, unmodified (see pricing.service.ts).

  @Internal('data-ops')
  @Post('fare-rules')
  createFareRuleForDataOps(@Query('tenantId') tenantId: string, @Body() dto: CreateFareRuleDto) {
    return this.pricingService.createFareRule(tenantId, dto);
  }

  @Internal('data-ops')
  @Get('fare-rules')
  listFareRulesForDataOps(@Query('tenantId') tenantId: string) {
    return this.pricingService.listFareRules(tenantId);
  }
}
