import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { ReportsService } from './reports.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportDefinitionService } from './report-definition.service.js';
import { ReportDefinitionController } from './report-definition.controller.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [ReportsController, ReportDefinitionController],
  providers: [PeersService, ReportsService, ReportDefinitionService],
})
export class AppModule {}
