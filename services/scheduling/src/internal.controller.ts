import { Controller, Get, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { BookingService } from './booking.service.js';

@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly bookingService: BookingService) {}

  @Internal('finance')
  @Get('payments')
  listPayments(
    @Query('tenantId') tenantId: string,
    @Query('branchId') branchId?: string,
    @Query('tripId') tripId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('method') method?: string,
  ) {
    return this.bookingService.listPaymentsForReconciliation(tenantId, { branchId, tripId, from, to, method });
  }
}
