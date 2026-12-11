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

/** Fired by Compliance itself when a HIGH/CRITICAL-severity emergency incident is reported,
 * so it lands in the immutable audit trail and is available to any future alerting consumer
 * (e.g. a notification service) via the shared stream, without Compliance taking a dependency
 * on that consumer. */
export interface EmergencyIncidentReportedEvent {
  tenantId: string;
  incidentId: string;
  tripId: string | null;
  vehicleId: string | null;
  severity: 'HIGH' | 'CRITICAL';
  category: string;
  description: string;
  reportedBy: 'STAFF' | 'GUEST';
}

export interface EventCatalog {
  'ticket.issued': TicketIssuedEvent;
  'booking.cancelled': BookingCancelledEvent;
  'trip.departed': TripDepartedEvent;
  'trip.completed': TripCompletedEvent;
  'cashier-session.closed': CashierSessionClosedEvent;
  'emergency-incident.reported': EmergencyIncidentReportedEvent;
}

export type EventType = keyof EventCatalog;

export const EVENT_SCHEMA_VERSIONS: Record<EventType, number> = {
  'ticket.issued': 1,
  'booking.cancelled': 1,
  'trip.departed': 1,
  'trip.completed': 1,
  'cashier-session.closed': 1,
  'emergency-incident.reported': 1,
};
