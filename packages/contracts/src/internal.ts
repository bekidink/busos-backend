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

export interface InternalPaymentRecord {
  bookingId: string;
  branchId: string | null;
  amountCents: number;
  method: 'CASH' | 'TELEBIRR' | 'CARD';
  status: 'PENDING' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  capturedAt: string | null;
}
