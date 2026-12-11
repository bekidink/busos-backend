import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { NetworkController } from './network.controller.js';
import { NetworkService } from './network.service.js';
import { PeersService } from './peers.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [NetworkController],
  providers: [NetworkService, PeersService],
})
export class AppModule {}
