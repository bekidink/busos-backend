import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { ApprovalRequestController } from './approval-request.controller.js';
import { InternalController } from './internal.controller.js';
import { ApprovalRequestService } from './approval-request.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [ApprovalRequestController, InternalController],
  providers: [ApprovalRequestService],
})
export class AppModule {}
