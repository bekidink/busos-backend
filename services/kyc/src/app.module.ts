import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { KycController } from './kyc.controller.js';
import { PlatformKycController } from './platform-kyc.controller.js';
import { KycService } from './kyc.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [KycController, PlatformKycController],
  providers: [PeersService, KycService],
})
export class AppModule {}
