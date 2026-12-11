import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { badRequest } from '@busos/common';

import { BannersService } from './banners.service.js';
import { BANNER_AUDIENCES } from './banners.dto.js';

/**
 * Not actually `@Public()` (every route in BusOS requires a bearer token
 * unless explicitly opted out) - "public-ish" means any authenticated user,
 * platform-admin or ordinary tenant staff, with no `@Roles` restriction.
 */
@ApiBearerAuth()
@ApiTags('banners')
@Controller('banners')
export class PublicBannersController {
  constructor(private readonly banners: BannersService) {}

  @Get('active')
  listActiveBanners(@Query('audience') audience: string) {
    if (!BANNER_AUDIENCES.includes(audience as (typeof BANNER_AUDIENCES)[number])) {
      throw badRequest('invalid_audience', `audience must be one of: ${BANNER_AUDIENCES.join(', ')}`);
    }
    return this.banners.listActiveBanners(audience as 'PLATFORM' | 'TENANT');
  }
}
