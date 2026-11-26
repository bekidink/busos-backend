import { Module } from '@nestjs/common';
import { coreModules, OutboxRelayHost } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { SchedulingController } from './scheduling.controller.js';
import { SchedulingService } from './scheduling.service.js';
import { BookingController } from './booking.controller.js';
import { BookingService } from './booking.service.js';
import { BrokerController } from './broker.controller.js';
import { BrokerService } from './broker.service.js';
import { InternalController } from './internal.controller.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [SchedulingController, BookingController, BrokerController, InternalController],
  providers: [PeersService, SchedulingService, BookingService, BrokerService, OutboxRelayHost(PrismaService)],
})
export class AppModule {}
