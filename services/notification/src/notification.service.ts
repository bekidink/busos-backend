import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from './prisma.service.js';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger('NotificationService');

  constructor(private readonly prisma: PrismaService) {}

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
}
