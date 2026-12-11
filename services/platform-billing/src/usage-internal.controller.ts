import { Body, Controller, Post } from '@nestjs/common';
import { Internal } from '@busos/common';

import { UsageService } from './usage.service.js';
import { IncrementUsageDto } from './usage.dto.js';

/**
 * Service-to-service only. Under `billing/internal/` so the gateway's
 * `isInternalPath` check refuses it outright (see packages/contracts' route
 * table header note) - only another service's own direct HTTP call (e.g. via
 * `InternalClient`), never a client through the gateway, can reach this.
 */
@Controller('billing/internal')
export class UsageInternalController {
  constructor(private readonly usage: UsageService) {}

  /**
   * Called by another service right after it performs a metered action (e.g.
   * booking creates a booking -> increments `bookings_per_month`). Never
   * rejects the caller - it only reports whether the tenant is now over its
   * plan's quota for this metric. Whether to act on `overQuota` (e.g. refuse
   * further bookings) is a policy decision for the calling service, not this
   * endpoint.
   */
  @Internal()
  @Post('usage/increment')
  increment(@Body() dto: IncrementUsageDto) {
    return this.usage.increment(dto);
  }
}
