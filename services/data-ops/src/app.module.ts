import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { DataOpsController } from './data-ops.controller.js';
import { DataOpsService } from './data-ops.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [DataOpsController],
  providers: [PeersService, DataOpsService],
})
export class AppModule {}
