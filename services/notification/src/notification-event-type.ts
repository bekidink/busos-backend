/**
 * The kinds of real-time events the platform pushes over the notifications websocket gateway.
 * Kept as a plain TS constant (mirrored 1:1 by the `notification_event_type` Prisma enum) so DTO
 * validation doesn't depend on the generated Prisma client being up to date.
 */
export const NOTIFICATION_EVENT_TYPES = [
  'TRIP_DEPARTURE_REMINDER',
  'TRIP_DELAYED',
  'TRIP_CANCELLED',
  'BOOKING_CONFIRMED',
  'REFUND_ISSUED',
  'SUPPORT_TICKET_UPDATED',
  'EMERGENCY_ALERT',
] as const;

export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];
