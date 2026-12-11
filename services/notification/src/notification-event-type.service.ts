import { Injectable } from '@nestjs/common';

import { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from './notification-event-type.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class NotificationEventTypeService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every catalog entry, with the tenant's override applied (missing row => enabled by default). */
  async list(tenantId: string) {
    const rows = await this.prisma.notificationEventTypeConfig.findMany({ where: { tenantId } });
    const overrides = new Map(rows.map((r) => [r.eventType, r.enabled]));
    return NOTIFICATION_EVENT_TYPES.map((eventType) => ({
      eventType,
      enabled: overrides.get(eventType) ?? true,
    }));
  }

  async setEnabled(tenantId: string, eventType: NotificationEventType, enabled: boolean) {
    const row = await this.prisma.notificationEventTypeConfig.upsert({
      where: { tenantId_eventType: { tenantId, eventType } },
      create: { tenantId, eventType, enabled },
      update: { enabled },
    });
    return { eventType: row.eventType, enabled: row.enabled };
  }

  async isEnabled(tenantId: string, eventType: NotificationEventType): Promise<boolean> {
    const row = await this.prisma.notificationEventTypeConfig.findUnique({
      where: { tenantId_eventType: { tenantId, eventType } },
    });
    return row?.enabled ?? true;
  }
}
