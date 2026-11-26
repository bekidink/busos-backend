// Shapes returned by other services' /internal routes. Scheduling calls fleet
// and network at trip-creation time only (never on the seat-hold hot path);
// finance calls scheduling to reconcile cash against issued payments.

export interface InternalSeat {
  id: string;
  seatNumber: string;
  rowIndex: number;
  colIndex: number;
  type: 'STANDARD' | 'VIP';
}

export interface InternalVehicle {
  id: string;
  tenantId: string;
  plateNumber: string;
  capacity: number;
  status: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED';
  seatMap: { id: string; seats: InternalSeat[] };
  /** Expired INSURANCE/ROADWORTHINESS/LIBRE record blocks assignment (PRD 6.4.3, SC-1). */
  hasBlockingExpiredDocuments: boolean;
  expiredDocumentTypes: string[];
}

export interface InternalRouteStop {
  stopId: string;
  sequence: number;
  distanceFromOriginKm: number;
  offsetMinutes: number;
}

export interface InternalRoute {
  id: string;
  tenantId: string;
  stops: InternalRouteStop[];
}

export interface InternalCrewMember {
  id: string;
  tenantId: string;
  fullName: string;
  role: 'DRIVER' | 'CONDUCTOR';
  status: 'ACTIVE' | 'SUSPENDED';
  /** Expired LICENSE record blocks assignment (PRD SC-3: block on mismatch or expiry). */
  hasBlockingExpiredDocuments: boolean;
  expiredDocumentTypes: string[];
}

/** What Booking needs to validate a hold/confirm against the trip's current state. */
export interface InternalTripSummary {
  id: string;
  tenantId: string;
  status: 'SCHEDULED' | 'BOARDING' | 'DEPARTED' | 'COMPLETED' | 'CANCELLED';
  basePriceCents: number;
  currency: string;
}

/** What inventory needs to lazily mirror a trip's seats and resolve stop-id -> sequence. */
export interface InternalTripSeatSnapshot {
  tripId: string;
  tenantId: string;
  tripStops: { stopId: string; sequence: number }[];
  seats: InternalSeat[];
}

/** What sales-channels needs to compute a broker/agent's commission ledger for a period. */
export interface InternalBookingSummary {
  id: string;
  pnr: string;
  totalAmountCents: number;
  createdAt: string;
}

export interface InternalSeatBooking {
  id: string;
  tripId: string;
  seatId: string;
  seatNumber: string;
  fromStopSequence: number;
  toStopSequence: number;
  status: 'HELD' | 'CONFIRMED' | 'CANCELLED';
  holdExpiresAt: string | null;
  bookingId: string | null;
}

export interface InternalHoldResult {
  seatBookings: InternalSeatBooking[];
  holdExpiresAt: string;
}

export interface InternalPayment {
  id: string;
  tenantId: string;
  bookingId: string;
  tripId: string;
  branchId: string | null;
  amountCents: number;
  method: 'CASH' | 'TELEBIRR' | 'CARD';
  status: 'PENDING' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  reference: string | null;
  capturedAt: string | null;
}

export interface InternalPaymentRecord {
  bookingId: string;
  branchId: string | null;
  amountCents: number;
  method: 'CASH' | 'TELEBIRR' | 'CARD';
  status: 'PENDING' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  capturedAt: string | null;
}
