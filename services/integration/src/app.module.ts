import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PartnerCredentialController, PartnerAuthController } from './partner-credential.controller.js';
import { PartnerCredentialService } from './partner-credential.service.js';
import { WebhookSubscriptionController } from './webhook-subscription.controller.js';
import { WebhookSubscriptionService } from './webhook-subscription.service.js';
import { WebhookDeliveryController } from './webhook-delivery.controller.js';
import { WebhookDeliveryService } from './webhook-delivery.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [PartnerCredentialController, PartnerAuthController, WebhookSubscriptionController, WebhookDeliveryController],
  providers: [PartnerCredentialService, WebhookSubscriptionService, WebhookDeliveryService],
})
export class AppModule {}
