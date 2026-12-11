import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { LoyaltyAccountController } from './loyalty-account.controller.js';
import { LoyaltyAccountService } from './loyalty-account.service.js';
import { VoucherController } from './voucher.controller.js';
import { VoucherService } from './voucher.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [LoyaltyAccountController, VoucherController],
  providers: [LoyaltyAccountService, VoucherService],
})
export class AppModule {}
