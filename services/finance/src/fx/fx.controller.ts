import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '@busos/common';

import { ConvertFxQueryDto, CreateExchangeRateDto, ListExchangeRatesDto } from './fx.dto.js';
import { FxService } from './fx.service.js';

/**
 * Manual FX rate book, nested under the existing '/api/v1/finance' gateway prefix (see
 * packages/contracts/src/modules.ts) - no contracts rebuild required. Currency/ExchangeRate are
 * platform-wide reference data, not tenant-scoped (a currency and its rate history either exist
 * in the system or don't), so unlike the rest of finance these routes don't take @CurrentTenantId.
 */
@ApiBearerAuth()
@ApiTags('finance-fx')
@Controller('finance/fx')
export class FxController {
  constructor(private readonly fx: FxService) {}

  @Roles('OWNER', 'ADMIN')
  @Post('rates')
  createRate(@Body() dto: CreateExchangeRateDto) {
    return this.fx.createRate(dto);
  }

  @Get('rates')
  listRates(@Query() query: ListExchangeRatesDto) {
    return this.fx.listRates(query);
  }

  @Get('convert')
  convert(@Query() query: ConvertFxQueryDto) {
    return this.fx.convert(query.amountCents, query.from, query.to, query.at);
  }
}
