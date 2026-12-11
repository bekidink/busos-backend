import { Module } from '@nestjs/common';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { NotificationController } from './notification.controller.js';
import { NotificationService } from './notification.service.js';
import { NotificationEventTypeController } from './notification-event-type.controller.js';
import { NotificationEventTypeService } from './notification-event-type.service.js';
import { NotificationsGateway } from './notifications.gateway.js';
import { EventConsumerHost } from './event-consumer.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [NotificationController, NotificationEventTypeController],
  providers: [NotificationService, NotificationEventTypeService, NotificationsGateway, EventConsumerHost],
})
export class AppModule {}
