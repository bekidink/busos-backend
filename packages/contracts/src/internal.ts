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
  /** Any CRITICAL-severity, unresolved (not RESOLVED) VehicleDefect - additive alongside
   * hasBlockingExpiredDocuments above; also fails scheduling's VEHICLE_INSPECTION_CLEARED
   * dispatch-readiness check. */
  hasUnresolvedCriticalDefects: boolean;
  criticalDefectDescriptions: string[];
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
  /**
   * The CrewProfile (separate id space - see InternalCrewAssignmentCheck below) linked to this
   * CrewMember via CrewProfile.crewMemberId, or null if this CrewMember has never been linked to
   * one. Scheduling's assignCrew uses this to resolve which CrewProfile (if any) to run the
   * eligibility check against; null means "no eligibility data available for this crew member
   * yet" - assignCrew treats that as allow, not block, so crew not yet migrated onto the
   * CrewProfile workforce system aren't locked out of assignment.
   */
  crewProfileId: string | null;
}

/**
 * Fleet's crew-workforce scheduling-conflict check (GET /internal/crew/:crewProfileId/
 * assignment-check) - the hard, no-bypass gate scheduling's assign-crew flow calls for both
 * driverId and conductorId before completing an assignment, but only when
 * InternalCrewMember.crewProfileId resolved to something non-null (see SchedulingService.
 * assignCrew). `crewProfileId` is fleet's CrewProfile.id, a separate id space from
 * InternalCrewMember.id above (see fleet's schema.prisma for why they're parallel model
 * families).
 */
export interface InternalCrewAssignmentCheck {
  eligible: boolean;
  reasons: string[];
}

/** What Booking needs to validate a hold/confirm against the trip's current state, and to get a fare quote. */
export interface InternalTripSummary {
  id: string;
  tenantId: string;
  routeId: string;
  status: 'SCHEDULED' | 'BOARDING' | 'DEPARTED' | 'DELAYED' | 'COMPLETED' | 'CANCELLED';
  basePriceCents: number;
  currency: string;
  /** PASSENGER (default) goes through the normal seat-booking flow; CARGO trips don't. */
  tripType?: 'PASSENGER' | 'CARGO';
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

/** What Pricing returns for a fare quote - falls back to a flat per-seat price when the route has no fare rule. */
export interface InternalQuote {
  amountCents: number;
  currency: string;
  breakdown: Record<string, unknown>;
}

export interface InternalPaymentRecord {
  bookingId: string;
  branchId: string | null;
  amountCents: number;
  method: 'CASH' | 'TELEBIRR' | 'CARD';
  status: 'PENDING' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  capturedAt: string | null;
}

/** What the approvals service returns for a "four-eyes" approval request (see services/approvals) -
 * what a requesting service (e.g. booking, for a large refund) gets back from creating one and
 * from polling/syncing its outcome. */
export interface InternalApprovalRequest {
  id: string;
  tenantId: string;
  requestType: string;
  referenceId: string;
  requestedByUserId: string;
  amountCents: number | null;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  decidedByUserId: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

/**
 * What platform-billing returns from a metered-usage increment (see
 * UsageService.increment / POST billing/internal/usage/increment). Callers
 * (e.g. BookingService.holdSeats, FleetService.createVehicle,
 * TenancyService.createMembership) treat this as fire-and-forget - a failure
 * to reach platform-billing, or `overQuota` being true, never blocks or fails
 * the caller's own already-successful operation.
 */
export interface InternalUsageIncrementResult {
  currentValue: number;
  limitValue: number | null;
  overQuota: boolean;
}
