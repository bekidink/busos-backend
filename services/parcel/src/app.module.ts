import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { ParcelController } from './parcel.controller.js';
import { ParcelService } from './parcel.service.js';
import { BaggageController } from './baggage.controller.js';
import { BaggageService } from './baggage.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [ParcelController, BaggageController],
  providers: [PeersService, ParcelService, BaggageService],
})
export class AppModule {}
