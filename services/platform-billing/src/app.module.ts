import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PlatformBillingController } from './platform-billing.controller.js';
import { PlatformBillingService } from './platform-billing.service.js';
import { PlatformAdminController } from './platform-admin.controller.js';
import { PublicBannersController } from './public-banners.controller.js';
import { UsageInternalController } from './usage-internal.controller.js';
import { PlansService } from './plans.service.js';
import { CommissionService } from './commission.service.js';
import { BannersService } from './banners.service.js';
import { UsageService } from './usage.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [PlatformBillingController, PlatformAdminController, PublicBannersController, UsageInternalController],
  providers: [PlatformBillingService, PlansService, CommissionService, BannersService, UsageService],
})
export class AppModule {}
