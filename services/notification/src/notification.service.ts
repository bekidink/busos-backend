import { Injectable, Logger } from '@nestjs/common';
import { skipTake, toPage } from '@busos/common';

import type { ListNotificationEventsQueryDto } from './notification.dto.js';
import { NotificationEventTypeService } from './notification-event-type.service.js';
import type { NotificationEventType } from './notification-event-type.js';
import { NotificationsGateway, tenantRoom, userRoom } from './notifications.gateway.js';
import { PrismaService } from './prisma.service.js';

/** Socket.io event name every pushed management event is emitted under; clients switch on `eventType` inside the payload. */
export const NOTIFICATION_SOCKET_EVENT = 'notification';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger('NotificationService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventTypes: NotificationEventTypeService,
    private readonly gateway: NotificationsGateway,
  ) {}

  /** Stands in for a real SMS/email gateway: logs the send so the event-driven path is provable end to end. */
  async send(tenantId: string, channel: 'SMS' | 'EMAIL', recipient: string, template: string, payload: object) {
    this.logger.log(`[${channel}] -> ${recipient}: ${template} ${JSON.stringify(payload)}`);
    return this.prisma.notificationLog.create({
      data: { tenantId, channel, recipient, template, payload, status: 'SENT' },
    });
  }

  listLogs(tenantId: string) {
    return this.prisma.notificationLog.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  /**
   * The integration point other services call (via POST /notifications/publish) to push a
   * management event over the websocket gateway. Pushes to the tenant's room, or - when `userId`
   * is given - only to that user's room. If the event type is disabled for the tenant, or no
   * socket is connected to receive it, the event is still logged with `deliveredAt: null`; there
   * is no retry/offline queue.
   */
  async publish(tenantId: string, eventType: NotificationEventType, payload: object, userId?: string) {
    const enabled = await this.eventTypes.isEnabled(tenantId, eventType);
    let delivered = false;
    if (enabled) {
      const room = userId ? userRoom(tenantId, userId) : tenantRoom(tenantId);
      delivered = await this.gateway.emitToRoom(room, NOTIFICATION_SOCKET_EVENT, {
        eventType,
        payload,
        tenantId,
        userId: userId ?? null,
        occurredAt: new Date().toISOString(),
      });
    } else {
      this.logger.log(`event type ${eventType} is disabled for tenant ${tenantId}; logging without pushing`);
    }

    return this.prisma.notificationEvent.create({
      data: {
        tenantId,
        eventType,
        payload,
        userId: userId ?? null,
        deliveredAt: delivered ? new Date() : null,
      },
    });
  }

  async listEvents(tenantId: string, query: ListNotificationEventsQueryDto) {
    const where = {
      tenantId,
      ...(query.eventType ? { eventType: query.eventType } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.notificationEvent.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake(query) }),
      this.prisma.notificationEvent.count({ where }),
    ]);
    return toPage(items, total, query);
  }
}
