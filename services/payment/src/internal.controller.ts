import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { PaymentService } from './payment.service.js';
import { CreatePaymentDto, RefundPaymentDto } from './payment.dto.js';

/** No real gateway webhook yet, so every route here is called by another service, never by a client directly. */
@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly paymentService: PaymentService) {}

  @Internal('booking')
  @Post('payments')
  createPayment(@Body() dto: CreatePaymentDto) {
    return this.paymentService.createPayment(dto);
  }

  @Internal('booking', 'finance')
  @Post('payments/:paymentId/refund')
  refundPayment(@Param('paymentId') paymentId: string, @Body() dto: RefundPaymentDto) {
    return this.paymentService.refundPayment(paymentId, dto);
  }

  @Internal('booking')
  @Get('bookings/:bookingId/payments')
  listForBooking(@Param('bookingId') bookingId: string) {
    return this.paymentService.listForBooking(bookingId);
  }

  @Internal('finance')
  @Get('payments')
  listForReconciliation(
    @Query('tenantId') tenantId: string,
    @Query('branchId') branchId?: string,
    @Query('tripId') tripId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('method') method?: string,
  ) {
    return this.paymentService.listForReconciliation({ tenantId, branchId, tripId, from, to, method });
  }
}
