import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { CallLogController } from './call-log.controller.js';
import { CallLogService } from './call-log.service.js';
import { env, SERVICE_NAME } from './config.js';
import { CustomerProfileController } from './customer-profile.controller.js';
import { CustomerProfileService } from './customer-profile.service.js';
import { LostPropertyController } from './lost-property.controller.js';
import { LostPropertyService } from './lost-property.service.js';
import { NoShowController } from './no-show.controller.js';
import { NoShowService } from './no-show.service.js';
import { PlatformTicketsController } from './platform-tickets.controller.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [
    SupportController,
    PlatformTicketsController,
    NoShowController,
    CustomerProfileController,
    LostPropertyController,
    CallLogController,
  ],
  providers: [SupportService, NoShowService, CustomerProfileService, LostPropertyService, CallLogService],
})
export class AppModule {}
