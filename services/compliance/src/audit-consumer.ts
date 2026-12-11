import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { REDIS, StreamConsumer } from '@busos/common';
import type { EventEnvelope } from '@busos/contracts';
import type { Redis } from 'ioredis';

import { ComplianceService } from './compliance.service.js';
import { PrismaService } from './prisma.service.js';

/** Every event type the catalog currently defines records the same way: one immutable row. */
const record = (compliance: ComplianceService) => async (event: EventEnvelope) => {
  const tenantId = (event.data as { tenantId?: string }).tenantId ?? null;
  await compliance.record(event, tenantId);
};

@Injectable()
export class AuditConsumerHost implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly consumer: StreamConsumer;

  constructor(
    @Inject(REDIS) redis: Redis,
    prisma: PrismaService,
    compliance: ComplianceService,
  ) {
    const handle = record(compliance);
    this.consumer = new StreamConsumer(redis, prisma, 'compliance', `compliance-${process.pid}`, {
      'ticket.issued': handle,
      'booking.cancelled': handle,
      'trip.departed': handle,
      'trip.completed': handle,
      'cashier-session.closed': handle,
    });
  }

  async onApplicationBootstrap() {
    await this.consumer.start();
  }

  async beforeApplicationShutdown() {
    await this.consumer.stop();
  }
}
