import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { REDIS, StreamConsumer } from '@busos/common';
import type { Redis } from 'ioredis';

import { NotificationService } from './notification.service.js';
import { PrismaService } from './prisma.service.js';

/** Subscribes to the event stream and turns the handful of events notification cares about into sent notifications. */
@Injectable()
export class EventConsumerHost implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly consumer: StreamConsumer;

  constructor(
    @Inject(REDIS) redis: Redis,
    prisma: PrismaService,
    notifications: NotificationService,
  ) {
    this.consumer = new StreamConsumer(redis, prisma, 'notification', `notification-${process.pid}`, {
      'ticket.issued': async (event) => {
        const { passengerPhone, passengerName, pnr, seatNumber } = event.data;
        if (!passengerPhone) return;
        await notifications.send(event.data.tenantId, 'SMS', passengerPhone, 'ticket.issued', {
          passengerName,
          pnr,
          seatNumber,
        });
      },
      'booking.cancelled': async (event) => {
        if (!event.data.passengerPhone) return;
        await notifications.send(event.data.tenantId, 'SMS', event.data.passengerPhone, 'booking.cancelled', {
          bookingId: event.data.bookingId,
          reason: event.data.reason,
        });
      },
      'cashier-session.closed': async (event) => {
        await notifications.send(event.data.tenantId, 'EMAIL', `branch:${event.data.branchId}`, 'cashier-session.closed', {
          sessionId: event.data.sessionId,
          varianceCents: event.data.varianceCents,
        });
      },
    });
  }

  async onApplicationBootstrap() {
    await this.consumer.start();
  }

  async beforeApplicationShutdown() {
    await this.consumer.stop();
  }
}
