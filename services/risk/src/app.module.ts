import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { ActivityRuleController } from './activity-rule.controller.js';
import { ActivityRuleService } from './activity-rule.service.js';
import { ActivityObservationController } from './activity-observation.controller.js';
import { ActivityObservationService } from './activity-observation.service.js';
import { ReviewNoteController } from './review-note.controller.js';
import { ReviewNoteService } from './review-note.service.js';
import { InternalController } from './internal.controller.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [ActivityRuleController, ActivityObservationController, ReviewNoteController, InternalController],
  providers: [ActivityRuleService, ActivityObservationService, ReviewNoteService],
})
export class AppModule {}
