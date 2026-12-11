import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { ComplianceController } from './compliance.controller.js';
import { ComplianceService } from './compliance.service.js';
import { AuditConsumerHost } from './audit-consumer.js';
import { EmergencyIncidentController } from './emergency-incident.controller.js';
import { EmergencyIncidentService } from './emergency-incident.service.js';
import { InsuranceClaimController } from './insurance-claim.controller.js';
import { InsuranceClaimService } from './insurance-claim.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [ComplianceController, EmergencyIncidentController, InsuranceClaimController],
  providers: [ComplianceService, AuditConsumerHost, EmergencyIncidentService, InsuranceClaimService],
})
export class AppModule {}
