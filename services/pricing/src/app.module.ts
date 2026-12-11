import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { PricingController } from './pricing.controller.js';
import { PricingService } from './pricing.service.js';
import { InternalController } from './internal.controller.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [PricingController, InternalController],
  providers: [PeersService, PricingService],
})
export class AppModule {}
