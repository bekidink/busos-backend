import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { SupplierController } from './supplier.controller.js';
import { SupplierService } from './supplier.service.js';
import { RequisitionController } from './requisition.controller.js';
import { RequisitionService } from './requisition.service.js';
import { PurchaseOrderController } from './purchase-order.controller.js';
import { PurchaseOrderService } from './purchase-order.service.js';
import { PeersService } from './peers.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [SupplierController, RequisitionController, PurchaseOrderController],
  providers: [SupplierService, RequisitionService, PurchaseOrderService, PeersService],
})
export class AppModule {}
