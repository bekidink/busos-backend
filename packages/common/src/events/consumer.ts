import { Logger } from '@nestjs/common';
import { EVENT_STREAM, type EventEnvelope, type EventType } from '@busos/contracts';
import type { Redis } from 'ioredis';

export interface InboxDb {
  processedEvent: {
    findUnique(args: { where: { eventId: string } }): Promise<{ eventId: string } | null>;
    create(args: { data: { eventId: string; eventType: string } }): Promise<unknown>;
  };
}

export type EventHandlers = { [K in EventType]?: (event: EventEnvelope<K>) => Promise<void> };

/**
 * Reads `EVENT_STREAM` as a named consumer group, dedupes against the
 * service's `processed_events` inbox (so a redelivered event after a crash is
 * a no-op), and dispatches to whichever handler matches `eventType`. Delivery
 * is at-least-once; handlers must be idempotent regardless of the inbox.
 */
export class StreamConsumer {
  private readonly logger = new Logger('StreamConsumer');
  private stopped = false;
  private loop: Promise<void> | null = null;

  constructor(
    private readonly redis: Redis,
    private readonly db: InboxDb,
    private readonly group: string,
    private readonly consumerName: string,
    private readonly handlers: EventHandlers,
  ) {}

  async start() {
    await this.redis
      .xgroup('CREATE', EVENT_STREAM, this.group, '$', 'MKSTREAM')
      .catch((error) => {
        if (!String(error).includes('BUSYGROUP')) throw error;
      });
    this.loop = this.run();
  }

  async stop() {
    this.stopped = true;
    await this.loop;
  }

  private async run() {
    while (!this.stopped) {
      try {
        const result = await this.redis.xreadgroup(
          'GROUP',
          this.group,
          this.consumerName,
          'COUNT',
          20,
          'BLOCK',
          2000,
          'STREAMS',
          EVENT_STREAM,
          '>',
        );
        if (!result) continue;
        for (const [, messages] of result as [string, [string, string[]][]][]) {
          for (const [id, fields] of messages) {
            await this.handle(id, fields);
          }
        }
      } catch (error) {
        this.logger.error(`Stream read failed: ${error}`);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }

  private async handle(id: string, fields: string[]) {
    const raw = fields[fields.indexOf('envelope') + 1] ?? '{}';
    const event = JSON.parse(raw) as EventEnvelope;
    try {
      const already = await this.db.processedEvent.findUnique({ where: { eventId: event.eventId } });
      if (!already) {
        const handler = this.handlers[event.eventType];
        if (handler) await handler(event as never);
        await this.db.processedEvent.create({ data: { eventId: event.eventId, eventType: event.eventType } });
      }
      await this.redis.xack(EVENT_STREAM, this.group, id);
    } catch (error) {
      this.logger.error(`Failed to process ${event.eventType} (${event.eventId}): ${error}`);
      // Left unacked: redelivered to this consumer group on the next read.
    }
  }
}
