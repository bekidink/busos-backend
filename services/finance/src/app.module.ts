import { Module } from '@nestjs/common';
import { coreModules, OutboxRelayHost } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { FinanceController } from './finance.controller.js';
import { FinanceService } from './finance.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [FinanceController],
  providers: [PeersService, FinanceService, OutboxRelayHost(PrismaService)],
})
export class AppModule {}
