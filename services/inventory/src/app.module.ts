import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { InventoryController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';
import { InternalController } from './internal.controller.js';
import { AddOnServicesController } from './add-on-services.controller.js';
import { AddOnServicesService } from './add-on-services.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [InventoryController, InternalController, AddOnServicesController],
  providers: [PeersService, InventoryService, AddOnServicesService],
})
export class AppModule {}
