import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { ComponentHealthService } from './component-health.service.js';
import { ServiceComponentService } from './service-component.service.js';
import { IncidentService } from './incident.service.js';
import { MaintenanceWindowService } from './maintenance-window.service.js';
import { OverviewService } from './overview.service.js';
import { StatusPageController } from './status-page.controller.js';
import { StatusPageAdminController } from './status-page-admin.controller.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [StatusPageController, StatusPageAdminController],
  providers: [ComponentHealthService, ServiceComponentService, IncidentService, MaintenanceWindowService, OverviewService],
})
export class AppModule {}
