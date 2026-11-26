import type { EventCatalog, EventType } from './events.js';

export interface DomainEvent<T extends EventType = EventType> {
  eventId: string;
  eventType: T;
  schemaVersion: number;
  occurredAt: string;
  producer: string;
  aggregateId: string;
  correlationId: string | null;
  data: EventCatalog[T];
}

export type EventEnvelope<T extends EventType = EventType> = DomainEvent<T>;
