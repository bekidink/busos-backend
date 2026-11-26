/** The platform's one Redis stream; consumers filter by `eventType`. */
export const EVENT_STREAM = 'busos:events';

export interface TicketIssuedEvent {
  tenantId: string;
  bookingId: string;
  tripId: string;
  ticketId: string;
  pnr: string;
  passengerName: string;
  passengerPhone: string | null;
  seatNumber: string;
}

export interface BookingCancelledEvent {
  tenantId: string;
  bookingId: string;
  tripId: string;
  passengerPhone: string | null;
  reason: string | null;
}

export interface TripDepartedEvent {
  tenantId: string;
  tripId: string;
}

export interface TripCompletedEvent {
  tenantId: string;
  tripId: string;
}

export interface CashierSessionClosedEvent {
  tenantId: string;
  sessionId: string;
  branchId: string;
  varianceCents: number;
}

export interface EventCatalog {
  'ticket.issued': TicketIssuedEvent;
  'booking.cancelled': BookingCancelledEvent;
  'trip.departed': TripDepartedEvent;
  'trip.completed': TripCompletedEvent;
  'cashier-session.closed': CashierSessionClosedEvent;
}

export type EventType = keyof EventCatalog;

export const EVENT_SCHEMA_VERSIONS: Record<EventType, number> = {
  'ticket.issued': 1,
  'booking.cancelled': 1,
  'trip.departed': 1,
  'trip.completed': 1,
  'cashier-session.closed': 1,
};
