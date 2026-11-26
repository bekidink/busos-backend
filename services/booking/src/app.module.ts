import { Module } from '@nestjs/common';
import { coreModules, OutboxRelayHost } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { BookingController } from './booking.controller.js';
import { BookingService } from './booking.service.js';
import { InternalController } from './internal.controller.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [BookingController, InternalController],
  providers: [PeersService, BookingService, OutboxRelayHost(PrismaService)],
})
export class AppModule {}
