import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PaymentService } from './payment.service.js';
import { PaymentGatewayService } from './gateway.service.js';
import { InternalController } from './internal.controller.js';
import { WebhookController } from './webhook.controller.js';
import { PlatformController } from './platform.controller.js';
import { PaymentIntentService } from './payment-intent.service.js';
import { PaymentIntentController } from './payment-intent.controller.js';
import { ChargebackController } from './chargeback.controller.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [InternalController, WebhookController, PlatformController, PaymentIntentController, ChargebackController],
  providers: [PaymentService, PaymentGatewayService, PaymentIntentService],
})
export class AppModule {}
