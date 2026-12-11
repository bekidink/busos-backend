import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '@busos/common';

import { PaymentGatewayService } from './gateway.service.js';
import type { GatewayWebhookPayload } from './gateway.service.js';

/**
 * Where a real Telebirr/card gateway would call back. Public because the
 * gateway holds no BusOS session - the HMAC signature is the auth.
 */
@ApiExcludeController()
@Controller('webhooks')
export class WebhookController {
  constructor(private readonly gateway: PaymentGatewayService) {}

  @Public()
  @Post('telebirr')
  handle(@Body() payload: GatewayWebhookPayload, @Headers('x-webhook-signature') signature: string) {
    return this.gateway.handleWebhook(payload, signature ?? '');
  }
}
