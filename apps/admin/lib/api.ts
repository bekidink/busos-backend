const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
  correlationId: string | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body?.error?.message ?? `Request failed with ${status}`);
  }
}

let authHeader = '';
export function setAuthToken(token: string | null) {
  authHeader = token ? `Bearer ${token}` : '';
}

/** Set by the auth provider; called on a 401 to try a silent refresh-and-retry once. */
let onUnauthorized: (() => Promise<string | null>) | null = null;
export function setUnauthorizedHandler(fn: typeof onUnauthorized) {
  onUnauthorized = fn;
}

async function request<T>(path: string, init?: RequestInit, retried = false): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(authHeader ? { authorization: authHeader } : {}),
      ...init?.headers,
    },
  });

  if (res.status === 401 && !retried && onUnauthorized) {
    const newToken = await onUnauthorized();
    if (newToken) return request<T>(path, init, true);
  }

  const text = await res.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, parsed as ApiErrorBody);
  return parsed as T;
}

export const get = <T>(path: string) => request<T>(path);
export const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
export const patch = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) });
export const del = <T>(path: string) => request<T>(path, { method: 'DELETE' });
export const put = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) });

// ---- Auth ----

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: { id: string; fullName: string; tenantId: string | null; role: string | null; branchId: string | null; isSuperAdmin: boolean };
}

export const login = (identifier: string, password: string, tenantSlug?: string) =>
  post<LoginResult>('/auth/login', { identifier, password, tenantSlug });

/** Self-service operator signup: creates a new tenant (status SANDBOX) + its first OWNER user
 * in one call, and immediately returns a logged-in session for them - same shape as login(). */
export const registerTenant = (data: {
  tenantName: string;
  tenantSlug: string;
  fullName: string;
  email: string;
  phone?: string;
  password: string;
}) => post<LoginResult>('/auth/register-tenant', data);

export const refreshSession = (refreshToken: string) =>
  post<{ accessToken: string; refreshToken: string; expiresIn: number }>('/auth/refresh', { refreshToken });

export const logout = () => post('/auth/logout');

// ---- Tenancy ----

export interface Branch {
  id: string;
  name: string;
  code: string;
  city?: string | null;
  address?: string | null;
  active: boolean;
}
export const listBranches = () => get<Branch[]>('/branches');
export const createBranch = (data: { name: string; code: string; city?: string }) => post<Branch>('/branches', data);
export const updateBranch = (branchId: string, data: { name?: string; code?: string; city?: string; address?: string }) =>
  patch<Branch>(`/branches/${branchId}`, data);
export const deactivateBranch = (branchId: string) => patch<Branch>(`/branches/${branchId}/deactivate`);
export const reactivateBranch = (branchId: string) => patch<Branch>(`/branches/${branchId}/reactivate`);

// ---- Platform (super-admin) ----

export interface PlatformTenant {
  id: string;
  name: string;
  slug: string;
  status: 'SANDBOX' | 'ACTIVE' | 'SUSPENDED';
  timezone: string;
  createdAt: string;
  _count: { memberships: number; branches: number };
}
export const listAllTenants = () => get<PlatformTenant[]>('/tenants/all');
export const updateTenantStatus = (tenantId: string, status: PlatformTenant['status']) =>
  patch<PlatformTenant>(`/tenants/${tenantId}/status`, { status });

export type MembershipRole = 'OWNER' | 'ADMIN' | 'DISPATCHER' | 'CASHIER' | 'CONDUCTOR' | 'DRIVER';
export interface Membership {
  id: string;
  role: MembershipRole;
  status: 'ACTIVE' | 'SUSPENDED';
  user: { id: string; fullName: string; email: string | null; phone: string | null };
  branch: Branch | null;
}
export const listMemberships = () => get<Membership[]>('/memberships');
export const createMembership = (data: {
  fullName: string;
  email: string;
  phone?: string;
  role: MembershipRole;
  temporaryPassword?: string;
  branchId?: string;
}) => post<Membership>('/memberships', data);
export const updateMembershipRole = (membershipId: string, role: MembershipRole) =>
  patch<Membership>(`/memberships/${membershipId}/role`, { role });
export const suspendMembership = (membershipId: string) => patch<Membership>(`/memberships/${membershipId}/suspend`);
export const reactivateMembership = (membershipId: string) => patch<Membership>(`/memberships/${membershipId}/reactivate`);

export interface PlatformManager {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
}
export const listPlatformManagers = () => get<PlatformManager[]>('/tenants/managers');
export const grantPlatformManager = (email: string) => post<PlatformManager>('/tenants/managers', { email });
export const revokePlatformManager = (userId: string) => patch<PlatformManager & { warning?: string }>(`/tenants/managers/${userId}/revoke`);

export const PERMISSIONS = [
  'MANAGE_STAFF',
  'MANAGE_BRANCHES',
  'MANAGE_NETWORK',
  'MANAGE_FLEET',
  'MANAGE_TRIPS',
  'MANAGE_PRICING',
  'MANAGE_SALES',
  'VIEW_FINANCE',
  'MANAGE_FINANCE',
  'CHECK_IN',
  'MANAGE_SUPPORT',
  'VIEW_REPORTS',
  'MANAGE_KYC',
  'MANAGE_PARCELS',
] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type RolePermissions = Record<MembershipRole, Permission[]>;
export const getRolePermissions = () => get<RolePermissions>('/memberships/role-permissions');
export const updateRolePermissions = (role: MembershipRole, permissions: Permission[]) =>
  patch<Permission[]>(`/memberships/role-permissions/${role}`, { permissions });

// ---- Network ----

export interface Stop {
  id: string;
  name: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  description?: string | null;
  imageFileId?: string | null;
  districtId?: string | null;
}
export interface RouteStop {
  stopId: string;
  sequence: number;
  distanceFromOriginKm: number;
  offsetMinutes: number;
  stop?: Stop;
}
export interface RouteEntity {
  id: string;
  name: string;
  code: string;
  stops: RouteStop[];
}

export const listStops = () => get<Stop[]>('/stops');
export const createStop = (data: { name: string; city: string; latitude?: number; longitude?: number }) => post<Stop>('/stops', data);
export const listRoutes = () => get<RouteEntity[]>('/routes');
export const createRoute = (data: {
  name: string;
  code: string;
  stops: { stopId: string; distanceFromOriginKm: number; offsetMinutes: number }[];
}) => post<RouteEntity>('/routes', data);
export const updateStop = (
  stopId: string,
  data: {
    name?: string;
    city?: string;
    latitude?: number;
    longitude?: number;
    description?: string;
    imageFileId?: string;
    districtId?: string | null;
  },
) => patch<Stop>(`/stops/${stopId}`, data);
export const deleteStop = (stopId: string) => del<{ id: string }>(`/stops/${stopId}`);
export const updateRoute = (
  routeId: string,
  data: { name?: string; stops?: { stopId: string; distanceFromOriginKm: number; offsetMinutes: number }[] },
) => patch<RouteEntity>(`/routes/${routeId}`, data);
export const deleteRoute = (routeId: string) => del<{ id: string }>(`/routes/${routeId}`);

// ---- Network: Districts ----

export type DistrictStatus = 'ACTIVE' | 'SUSPENDED';
export interface District {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  status: DistrictStatus;
  cancelledAt: string | null;
  cancelReason: string | null;
  reactivatedAt: string | null;
}
export interface DistrictWithStops extends District {
  stops: Stop[];
}

export const listDistricts = (filters?: { status?: DistrictStatus; q?: string }) => {
  const q = new URLSearchParams(filters as Record<string, string>).toString();
  return get<District[]>(`/districts${q ? `?${q}` : ''}`);
};
export const getDistrict = (districtId: string) => get<DistrictWithStops>(`/districts/${districtId}`);
export const createDistrict = (data: { name: string; description?: string; active?: boolean }) =>
  post<District>('/districts', data);
export const updateDistrict = (districtId: string, data: { name?: string; description?: string; active?: boolean }) =>
  patch<District>(`/districts/${districtId}`, data);
export const cancelDistrict = (districtId: string, reason: string) =>
  post<District>(`/districts/${districtId}/cancel`, { reason });
export const reactivateDistrict = (districtId: string) => post<District>(`/districts/${districtId}/reactivate`);

// ---- Fleet ----

export interface Seat {
  id: string;
  seatNumber: string;
  rowIndex: number;
  colIndex: number;
  type: 'STANDARD' | 'VIP';
}
export interface VehicleDocument {
  id: string;
  type: string;
  documentNumber: string;
  issuedAt: string | null;
  expiresAt: string | null;
  fileId: string | null;
}
export interface Vehicle {
  id: string;
  plateNumber: string;
  capacity: number;
  status: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED';
  seatMapId?: string;
  seatMap?: { id: string; seats: Seat[] };
  documents: VehicleDocument[];
}
export interface CrewMember {
  id: string;
  fullName: string;
  phone?: string | null;
  licenseNumber?: string | null;
  role: 'DRIVER' | 'CONDUCTOR';
  status: 'ACTIVE' | 'SUSPENDED';
}
export interface SeatMap {
  id: string;
  name: string;
  rows: number;
  columns: number;
  seatCount: number;
  seats?: Seat[];
}

export const listVehicles = () => get<Vehicle[]>('/vehicles');
export const listSeatMaps = () => get<SeatMap[]>('/seat-maps');
export const createSeatMap = (data: { name: string; rows: number; columns: number }) => post<SeatMap>('/seat-maps', data);
export const updateSeatMap = (seatMapId: string, data: { name?: string; seats?: { id: string; type: 'STANDARD' | 'VIP' }[] }) =>
  patch<SeatMap>(`/seat-maps/${seatMapId}`, data);
export const createVehicle = (data: { plateNumber: string; capacity: number; seatMapId: string }) => post<Vehicle>('/vehicles', data);
export const updateVehicle = (vehicleId: string, data: { plateNumber?: string; status?: Vehicle['status'] }) =>
  patch<Vehicle>(`/vehicles/${vehicleId}`, data);
export const deleteVehicle = (vehicleId: string) => del<{ id: string }>(`/vehicles/${vehicleId}`);
export const addVehicleDocument = (
  vehicleId: string,
  data: { type: string; documentNumber: string; issuedAt?: string; expiresAt?: string; fileId?: string },
) => post<VehicleDocument>(`/vehicles/${vehicleId}/documents`, data);
export const updateVehicleDocument = (
  documentId: string,
  data: { type?: string; documentNumber?: string; issuedAt?: string; expiresAt?: string; fileId?: string },
) => patch<VehicleDocument>(`/vehicles/documents/${documentId}`, data);
export const deleteVehicleDocument = (documentId: string) => del<{ id: string }>(`/vehicles/documents/${documentId}`);

// Fleet-planning only ("which vehicles serve which destinations") - not enforced anywhere,
// purely informational. routeId is an opaque reference to a network-service Route.
export const listVehicleRoutes = (vehicleId: string) => get<string[]>(`/vehicles/${vehicleId}/routes`);
export const assignVehicleRoute = (vehicleId: string, routeId: string) =>
  post<{ vehicleId: string; routeId: string }>(`/vehicles/${vehicleId}/routes`, { routeId });
export const unassignVehicleRoute = (vehicleId: string, routeId: string) =>
  del<{ vehicleId: string; routeId: string }>(`/vehicles/${vehicleId}/routes/${routeId}`);
export const listCrew = () => get<CrewMember[]>('/crew');
export const createCrewMember = (data: { fullName: string; role: 'DRIVER' | 'CONDUCTOR'; phone?: string; licenseNumber?: string }) =>
  post<CrewMember>('/crew', data);
export const updateCrewMember = (crewMemberId: string, data: { fullName?: string; phone?: string; licenseNumber?: string }) =>
  patch<CrewMember>(`/crew/${crewMemberId}`, data);
export const updateCrewStatus = (crewMemberId: string, status: 'ACTIVE' | 'SUSPENDED') =>
  patch<CrewMember>(`/crew/${crewMemberId}/status`, { status });

// ---- File attachments ----

export interface UploadedFile {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}
export async function uploadFile(file: File): Promise<UploadedFile> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_URL}/files`, {
    method: 'POST',
    headers: authHeader ? { authorization: authHeader } : undefined,
    body: form,
  });
  const text = await res.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, parsed as ApiErrorBody);
  return parsed as UploadedFile;
}
/** Downloads require the same bearer token as every other call, so a plain <a href> or <img src>
 * can't reach this endpoint directly - fetch the blob ourselves and hand the caller an object URL. */
export async function fetchFileBlobUrl(fileId: string): Promise<string> {
  const res = await fetch(`${API_URL}/files/${fileId}/download`, {
    headers: authHeader ? { authorization: authHeader } : undefined,
  });
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => null)) as ApiErrorBody);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

// ---- Scheduling ----

export type TripStatus = 'SCHEDULED' | 'BOARDING' | 'DEPARTED' | 'DELAYED' | 'COMPLETED' | 'CANCELLED';
export type TripType = 'PASSENGER' | 'CARGO';

export interface Trip {
  id: string;
  routeId: string;
  vehicleId: string;
  departureAt: string;
  departureAtEthiopian: string;
  status: TripStatus;
  basePriceCents: number;
  currency: string;
  driverId: string | null;
  conductorId: string | null;
  tripType: TripType;
  cargoCapacityKg: number | null;
  actualDepartureTime: string | null;
  actualArrivalTime: string | null;
  delayReason: string | null;
}

export const listTrips = (filters?: {
  routeId?: string;
  date?: string;
  vehicleId?: string;
  status?: string;
  from?: string;
  to?: string;
  tripType?: string;
}) => {
  const q = new URLSearchParams(filters as Record<string, string>).toString();
  return get<Trip[]>(`/trips${q ? `?${q}` : ''}`);
};
export const listUpcomingDepartures = (withinMinutes?: number) =>
  get<Trip[]>(`/trips/upcoming-departures${withinMinutes ? `?withinMinutes=${withinMinutes}` : ''}`);
export const createTrip = (data: {
  routeId: string;
  vehicleId: string;
  departureAt: string;
  basePriceCents: number;
  currency?: string;
  tripType?: TripType;
  cargoCapacityKg?: number;
}) => post<Trip>('/trips', data);
export const getTrip = (tripId: string) => get<Trip & { tripStops: { stopId: string; sequence: number }[] }>(`/trips/${tripId}`);
export const assignCrew = (tripId: string, data: { driverId?: string; conductorId?: string }) =>
  patch<Trip>(`/trips/${tripId}/assign-crew`, data);
export const updateTripStatus = (tripId: string, status: string) => patch<Trip>(`/trips/${tripId}/status`, { status });
export const rescheduleTrip = (tripId: string, data: { departureAt?: string; vehicleId?: string; routeId?: string }) =>
  patch<Trip>(`/trips/${tripId}`, data);
export const deleteTrip = (tripId: string) => del<{ id: string }>(`/trips/${tripId}`);
/** Provide exactly one of delayMinutes/newDepartureTime (newDepartureTime wins if both are sent), plus a reason. */
export const delayTrip = (tripId: string, data: { delayMinutes?: number; newDepartureTime?: string; reason: string }) =>
  post<Trip>(`/trips/${tripId}/delay`, data);

// ---- Inventory / Booking ----

export interface SeatAvailability {
  seatId: string;
  seatNumber: string;
  type: string;
  available: boolean;
}
export const getAvailability = (tripId: string, fromStopId: string, toStopId: string) =>
  get<SeatAvailability[]>(`/trips/${tripId}/availability?fromStopId=${fromStopId}&toStopId=${toStopId}`);

export interface ManifestEntry {
  ticketId: string;
  pnr: string;
  seatNumber: string;
  passengerName: string;
  passengerPhone: string | null;
  status: string;
  checkInCode: string | null;
}
export const getManifest = (tripId: string) => get<ManifestEntry[]>(`/trips/${tripId}/manifest`);
export const getOccupancy = (tripId: string) => get<{ tripId: string; totalSeats: number; confirmedSeats: number; occupancyRate: number }>(
  `/trips/${tripId}/occupancy`,
);
export const boardTicket = (tripId: string, ticketId: string) => post(`/trips/${tripId}/manifest/${ticketId}/board`);

export interface CheckInLookupResult {
  ticketId: string;
  pnr: string;
  seatNumber: string;
  passengerName: string;
  passengerPhone: string | null;
  status: string;
}
export const lookupCheckIn = (tripId: string, code: string) =>
  get<CheckInLookupResult>(`/trips/${tripId}/check-in/lookup?code=${encodeURIComponent(code)}`);
export const checkIn = (tripId: string, code: string) => post<CheckInLookupResult>(`/trips/${tripId}/check-in`, { code });

export interface InventorySeat {
  seatId: string;
  seatNumber: string;
  status: string;
  holdExpiresAt: string | null;
  bookingId: string | null;
  expired: boolean;
}
export const getTripInventory = (tripId: string) => get<InventorySeat[]>(`/trips/${tripId}/inventory`);
export const releaseSeatHold = (tripId: string, seatId: string) => post(`/trips/${tripId}/inventory/${seatId}/release`);

export interface HoldResult {
  id: string;
  pnr: string;
  totalAmountCents: number;
  currency: string;
  seatBookings: { id: string; seatId: string; seatNumber: string }[];
  holdExpiresAt: string;
}
export const holdSeats = (
  tripId: string,
  data: { fromStopId: string; toStopId: string; seatIds: string[]; channel: 'COUNTER' | 'AGENT'; passengerName?: string; passengerPhone?: string },
) => post<HoldResult>(`/trips/${tripId}/seat-holds`, data);
export const confirmBooking = (
  bookingId: string,
  data: { passengerName: string; passengerPhone?: string; paymentMethod: 'CASH' | 'TELEBIRR' | 'CARD' },
) => post(`/bookings/${bookingId}/confirm`, data);

export interface Ticket {
  id: string;
  bookingId: string;
  passengerName: string;
  seatNumber: string;
  fareAmountCents: number;
  status: 'ISSUED' | 'BOARDED' | 'CANCELLED';
  checkInCode: string | null;
}
export interface Payment {
  id: string;
  bookingId: string;
  amountCents: number;
  method: 'CASH' | 'TELEBIRR' | 'CARD';
  status: 'PENDING' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  reference: string | null;
  capturedAt: string | null;
}
export interface Booking {
  id: string;
  tripId: string;
  pnr: string;
  channel: string;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
  passengerName: string;
  passengerPhone: string | null;
  totalAmountCents: number;
  currency: string;
  cancellationNote: string | null;
  tickets: Ticket[];
  createdAt: string;
}
export const listBookings = (filters?: { tripId?: string; pnr?: string }) => {
  const q = new URLSearchParams(filters as Record<string, string>).toString();
  return get<Booking[]>(`/bookings${q ? `?${q}` : ''}`);
};
export const getBookingDetail = (bookingId: string) => get<Booking & { payments: Payment[] }>(`/bookings/${bookingId}`);
export type RefundBearer = 'CUSTOMER' | 'PLATFORM' | 'TENANT';
/** bearer overrides the default attribution for this cancellation's policy-driven refund (defaults to TENANT server-side). */
export const cancelBooking = (bookingId: string, reason?: string, bearer?: RefundBearer) =>
  post<Booking>(`/bookings/${bookingId}/cancel`, { reason, bearer });

export interface CancellationPolicyTier {
  hoursBeforeDeparture: number;
  refundPercentBps: number;
}
export interface CancellationPolicy {
  tenantId: string;
  tiers: CancellationPolicyTier[];
}
export const getCancellationPolicy = () => get<CancellationPolicy>('/cancellation-policy');
export const setCancellationPolicy = (tiers: CancellationPolicyTier[]) => put<CancellationPolicy>('/cancellation-policy', { tiers });

export interface Refund {
  id?: string;
  bookingId: string;
  amountCents: number;
  reason?: string | null;
  createdAt?: string;
}
/** Goodwill/manual refund - does NOT cancel the booking (stays CONFIRMED), distinct from cancelBooking's automatic policy-driven refund above.
 * bearer overrides the default attribution (defaults to PLATFORM server-side). */
export const manualRefund = (bookingId: string, amountCents: number, reason?: string, bearer?: RefundBearer) =>
  post<Refund>(`/bookings/${bookingId}/refund`, { amountCents, reason, bearer });
export const listRefunds = (bookingId: string) => get<Refund[]>(`/bookings/${bookingId}/refunds`);

// ---- Finance ----

export interface CashierSession {
  id: string;
  branchId: string;
  status: 'OPEN' | 'CLOSED';
  openingFloatCents: number;
  closingCashCents: number | null;
  varianceCents: number | null;
  openedAt: string;
}
export const listCashierSessions = () => get<CashierSession[]>('/cashier-sessions');
export const openCashierSession = (data: { branchId: string; openingFloatCents: number }) =>
  post<CashierSession>('/cashier-sessions/open', data);
export const closeCashierSession = (sessionId: string, closingCashCents: number) =>
  patch<CashierSession>(`/cashier-sessions/${sessionId}/close`, { closingCashCents });
export const getRevenueReport = (from: string, to: string) =>
  get<{ totalCents: number; transactionCount: number; byMethod: Record<string, number>; byBranch: Record<string, number> }>(
    `/reports/revenue?from=${from}&to=${to}`,
  );

export interface FinanceBookingRow {
  id: string;
  pnr: string;
  tripId: string;
  branchId: string | null;
  status: string;
  passengerName: string;
  passengerPhone: string | null;
  totalAmountCents: number;
  currency: string;
  createdAt: string;
}
export interface FinanceBookingsPage {
  items: FinanceBookingRow[];
  meta: { page: number; limit: number; total: number };
}
export const listFinanceBookings = (filters?: {
  branchId?: string;
  routeId?: string;
  dateFrom?: string;
  dateTo?: string;
  name?: string;
  page?: number;
  limit?: number;
}) => {
  const q = new URLSearchParams();
  if (filters?.branchId) q.set('branchId', filters.branchId);
  if (filters?.routeId) q.set('routeId', filters.routeId);
  if (filters?.dateFrom) q.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) q.set('dateTo', filters.dateTo);
  if (filters?.name) q.set('name', filters.name);
  q.set('page', String(filters?.page ?? 1));
  q.set('limit', String(filters?.limit ?? 20));
  return get<FinanceBookingsPage>(`/finance/bookings?${q.toString()}`);
};

export interface FinanceReconciliation {
  from: string;
  to: string;
  branchId: string | null;
  expectedRevenueCents: number;
  refundedCents: number;
  netExpectedCents: number;
  actualCapturedCents: number;
  varianceCents: number;
  hasDiscrepancy: boolean;
  bookingCount: number;
  paymentCount: number;
  refundCount: number;
  refundsByBearer: Record<string, number>;
  bookingsScanned: number;
  bookingsTotalInWindow: number;
}
export const getFinanceReconciliation = (filters: { dateFrom: string; dateTo: string; branchId?: string }) => {
  const q = new URLSearchParams({ dateFrom: filters.dateFrom, dateTo: filters.dateTo });
  if (filters.branchId) q.set('branchId', filters.branchId);
  return get<FinanceReconciliation>(`/finance/reconciliation?${q.toString()}`);
};

export type FinanceRefundStatus = 'COMPLETED' | 'PENDING_MANUAL';
export interface FinanceRefundRow {
  id: string;
  bookingId: string;
  branchId: string | null;
  paymentId: string | null;
  amountCents: number;
  reason: string | null;
  bearer: RefundBearer;
  policyDriven: boolean;
  refundPercentBps: number | null;
  status: FinanceRefundStatus;
  createdByUserId: string | null;
  createdAt: string;
  booking: { pnr: string; passengerName: string; tripId: string };
}
export interface FinanceRefundsResult {
  items: FinanceRefundRow[];
  summary: { count: number; totalAmountCents: number; totalsByBearer: Record<string, number> };
}
export const listFinanceRefunds = (filters?: {
  status?: FinanceRefundStatus;
  dateFrom?: string;
  dateTo?: string;
  branchId?: string;
}) => {
  const q = new URLSearchParams();
  if (filters?.status) q.set('status', filters.status);
  if (filters?.dateFrom) q.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) q.set('dateTo', filters.dateTo);
  if (filters?.branchId) q.set('branchId', filters.branchId);
  const qs = q.toString();
  return get<FinanceRefundsResult>(`/finance/refunds${qs ? `?${qs}` : ''}`);
};

// ---- Pricing ----

export interface FareRule {
  id: string;
  routeId: string;
  baseFareCents: number;
  perKmCents: number;
  active: boolean;
}
export interface PromoCode {
  id: string;
  code: string;
  discountBps: number;
  discountCents: number;
  redemptionCount: number;
  maxRedemptions: number | null;
  active: boolean;
  /** null = tenant-wide; set = only valid for bookings on that route ("destination-specific promo"). */
  routeId: string | null;
}
export const listFareRules = () => get<FareRule[]>('/fare-rules');
export const createFareRule = (data: { routeId: string; baseFareCents: number; perKmCents?: number }) => post<FareRule>('/fare-rules', data);
export const listPromoCodes = (routeId?: string) => get<PromoCode[]>(`/promo-codes${routeId ? `?routeId=${routeId}` : ''}`);
export const createPromoCode = (data: { code: string; discountBps?: number; discountCents?: number; maxRedemptions?: number; routeId?: string }) =>
  post<PromoCode>('/promo-codes', data);

export interface FareModifier {
  id: string;
  routeId: string | null;
  kind: 'DATE_RANGE' | 'DAYS_OF_WEEK';
  daysOfWeek: number[];
  validFrom: string | null;
  validTo: string | null;
  multiplierBps: number;
  active: boolean;
}
export const listFareModifiers = () => get<FareModifier[]>('/fare-modifiers');
export const createFareModifier = (data: {
  routeId?: string;
  kind: FareModifier['kind'];
  daysOfWeek?: number[];
  validFrom?: string;
  validTo?: string;
  multiplierBps: number;
}) => post<FareModifier>('/fare-modifiers', data);
export const updateFareModifier = (
  id: string,
  data: Partial<{ daysOfWeek: number[]; validFrom: string; validTo: string; multiplierBps: number; active: boolean }>,
) => patch<FareModifier>(`/fare-modifiers/${id}`, data);
export const deleteFareModifier = (id: string) => del<{ id: string }>(`/fare-modifiers/${id}`);

// ---- Sales ----

export interface Broker {
  id: string;
  name: string;
  phone?: string | null;
  commissionBps: number;
  active: boolean;
  branchId?: string | null;
}
export interface Agent {
  id: string;
  name: string;
  phone?: string | null;
  type: 'STAFF' | 'INDEPENDENT';
  commissionBps: number;
  salesLimit: number | null;
  active: boolean;
  branchId?: string | null;
}
export interface Ledger {
  bookingCount: number;
  totalSalesCents: number;
  commissionBps: number;
  commissionCents: number;
  bookings: { id: string; totalAmountCents: number }[];
}
export const listBrokers = (filters?: { active?: boolean; branchId?: string }) => {
  const q = new URLSearchParams();
  if (filters?.active !== undefined) q.set('active', String(filters.active));
  if (filters?.branchId) q.set('branchId', filters.branchId);
  const qs = q.toString();
  return get<Broker[]>(`/brokers${qs ? `?${qs}` : ''}`);
};
export const createBroker = (data: { name: string; phone?: string; commissionBps: number; branchId?: string }) => post<Broker>('/brokers', data);
export const updateBroker = (brokerId: string, data: { name?: string; phone?: string; commissionBps?: number; branchId?: string }) =>
  patch<Broker>(`/brokers/${brokerId}`, data);
export const deactivateBroker = (brokerId: string) => patch<Broker>(`/brokers/${brokerId}/deactivate`);
export const reactivateBroker = (brokerId: string) => patch<Broker>(`/brokers/${brokerId}/reactivate`);
export const getBrokerLedger = (brokerId: string, filters?: { from?: string; to?: string }) => {
  const q = new URLSearchParams(filters as Record<string, string>).toString();
  return get<Ledger>(`/brokers/${brokerId}/ledger${q ? `?${q}` : ''}`);
};

export type CommissionStatus = 'PENDING' | 'PAID';
export interface BrokerCommissionEntry {
  id: string;
  tenantId: string;
  brokerId: string;
  bookingId: string;
  saleAmountCents: number | null;
  amountCents: number;
  status: CommissionStatus;
  paidAt: string | null;
  createdAt: string;
}
export interface BrokerCommissionSummary {
  brokerId: string;
  pendingCents: number;
  pendingCount: number;
  paidCents: number;
  paidCount: number;
}
export const recordBrokerCommission = (brokerId: string, data: { bookingId: string; saleAmountCents?: number; amountCents?: number }) =>
  post<BrokerCommissionEntry>(`/brokers/${brokerId}/commissions`, data);
export const listBrokerCommissions = (brokerId: string, filters?: { status?: CommissionStatus; dateFrom?: string; dateTo?: string }) => {
  const q = new URLSearchParams();
  if (filters?.status) q.set('status', filters.status);
  if (filters?.dateFrom) q.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) q.set('dateTo', filters.dateTo);
  const qs = q.toString();
  return get<BrokerCommissionEntry[]>(`/brokers/${brokerId}/commissions${qs ? `?${qs}` : ''}`);
};
export const getBrokerCommissionSummary = (brokerId: string) =>
  get<BrokerCommissionSummary>(`/brokers/${brokerId}/commissions/summary`);
export const markBrokerCommissionPaid = (brokerId: string, entryId: string) =>
  post<BrokerCommissionEntry>(`/brokers/${brokerId}/commissions/${entryId}/mark-paid`);
export const listAgents = (filters?: { active?: boolean; branchId?: string }) => {
  const q = new URLSearchParams();
  if (filters?.active !== undefined) q.set('active', String(filters.active));
  if (filters?.branchId) q.set('branchId', filters.branchId);
  const qs = q.toString();
  return get<Agent[]>(`/agents${qs ? `?${qs}` : ''}`);
};
export const createAgent = (data: { name: string; phone?: string; type: Agent['type']; commissionBps: number; salesLimit?: number; branchId?: string }) =>
  post<Agent>('/agents', data);
export const deactivateAgent = (agentId: string) => patch<Agent>(`/agents/${agentId}/deactivate`);
export const reactivateAgent = (agentId: string) => patch<Agent>(`/agents/${agentId}/reactivate`);
export const getAgentLedger = (agentId: string, filters?: { from?: string; to?: string }) => {
  const q = new URLSearchParams(filters as Record<string, string>).toString();
  return get<Ledger>(`/agents/${agentId}/ledger${q ? `?${q}` : ''}`);
};

// ---- Support ----

export interface SupportTicket {
  id: string;
  subject: string;
  description: string;
  category: string;
  status: string;
  priority: string;
  createdAt: string;
}
export const listSupportTickets = () => get<SupportTicket[]>('/tickets');
export const updateTicketStatus = (ticketId: string, status: string) => patch<SupportTicket>(`/tickets/${ticketId}/status`, { status });

// ---- KYC ----

export interface KycSubject {
  id: string;
  subjectType: string;
  displayName: string;
  verificationLevel: string;
  status: string;
  consentGivenAt: string | null;
}
export const listKycSubjects = () => get<KycSubject[]>('/subjects');
export const reviewKycSubject = (subjectId: string, data: { verificationLevel: string; status: string; reviewNote?: string }) =>
  patch<KycSubject>(`/subjects/${subjectId}/review`, data);

// ---- Compliance ----

export interface AuditLogEntry {
  id: string;
  eventType: string;
  producer: string;
  aggregateId: string;
  occurredAt: string;
  payload: unknown;
}
export const listAuditLog = (filters?: { eventType?: string; producer?: string; aggregateId?: string; from?: string; to?: string }) => {
  const q = new URLSearchParams(filters as Record<string, string>).toString();
  return get<AuditLogEntry[]>(`/audit-log${q ? `?${q}` : ''}`);
};

// ---- Platform billing ----

export interface TenantInvoice {
  id: string;
  periodStart: string;
  periodEnd: string;
  amountCents: number;
  status: string;
}
export const listTenantInvoices = () => get<TenantInvoice[]>('/billing/invoices');
export const createTenantInvoice = (data: { periodStart: string; periodEnd: string; amountCents: number }) =>
  post<TenantInvoice>('/billing/invoices', data);

// ---- Parcel ----

export interface Parcel {
  id: string;
  trackingCode: string;
  senderName: string;
  receiverName: string;
  weightKg: number;
  feeCents: number;
  status: string;
}
export const listParcels = () => get<Parcel[]>('/parcels');
export const bookParcel = (data: {
  tripId: string;
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  fromStopId: string;
  toStopId: string;
  weightKg: number;
}) => post<Parcel>('/parcels', data);
export const updateParcelStatus = (parcelId: string, status: string) => patch<Parcel>(`/parcels/${parcelId}/status`, { status });

// ---- Add-on services ----

export const ADD_ON_CATEGORIES = ['FOOD', 'BAGGAGE_ALLOWANCE', 'LOUNGE', 'OTHER'] as const;
export type AddOnCategory = (typeof ADD_ON_CATEGORIES)[number];
export interface AddOnService {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  category: AddOnCategory;
  priceCents: number;
  active: boolean;
  routeId: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface AddOnSelection {
  id: string;
  tenantId: string;
  bookingId: string;
  addOnServiceId: string;
  quantity: number;
  unitPriceCentsAtSelection: number;
  createdAt: string;
  addOnService?: AddOnService;
}
export const listAddOnServices = (filters?: { category?: AddOnCategory; active?: boolean }) => {
  const q = new URLSearchParams();
  if (filters?.category) q.set('category', filters.category);
  if (filters?.active !== undefined) q.set('active', String(filters.active));
  const qs = q.toString();
  return get<AddOnService[]>(`/add-on-services${qs ? `?${qs}` : ''}`);
};
export const getAddOnService = (addOnServiceId: string) => get<AddOnService>(`/add-on-services/${addOnServiceId}`);
export const createAddOnService = (data: {
  name: string;
  description?: string;
  category: AddOnCategory;
  priceCents: number;
  routeId?: string;
}) => post<AddOnService>('/add-on-services', data);
export const updateAddOnService = (
  addOnServiceId: string,
  data: { name?: string; description?: string; category?: AddOnCategory; priceCents?: number; active?: boolean },
) => patch<AddOnService>(`/add-on-services/${addOnServiceId}`, data);
export const deleteAddOnService = (addOnServiceId: string) => del<{ id: string; deleted: boolean }>(`/add-on-services/${addOnServiceId}`);
export const createAddOnSelection = (addOnServiceId: string, data: { bookingId: string; quantity?: number }) =>
  post<AddOnSelection>(`/add-on-services/${addOnServiceId}/selections`, data);
export const listAddOnSelectionsForBooking = (bookingId: string) =>
  get<AddOnSelection[]>(`/bookings/${bookingId}/add-on-selections`);

// ---- Baggage ----

export const BAGGAGE_STATUSES = ['CHECKED_IN', 'LOADED', 'UNLOADED', 'CLAIMED', 'LOST'] as const;
export type BaggageStatus = (typeof BAGGAGE_STATUSES)[number];
export interface Baggage {
  id: string;
  tenantId: string;
  bookingId: string;
  tripId: string;
  tagNumber: string;
  weightKg: number | null;
  status: BaggageStatus;
  checkedInByUserId: string | null;
  createdAt: string;
  statusUpdatedAt: string;
}
export const checkInBaggage = (data: { bookingId: string; tripId: string; weightKg?: number }) => post<Baggage>('/baggage', data);
export const listBaggage = (filters?: { bookingId?: string; tripId?: string; status?: BaggageStatus; tagNumber?: string }) => {
  const q = new URLSearchParams();
  if (filters?.bookingId) q.set('bookingId', filters.bookingId);
  if (filters?.tripId) q.set('tripId', filters.tripId);
  if (filters?.status) q.set('status', filters.status);
  if (filters?.tagNumber) q.set('tagNumber', filters.tagNumber);
  const qs = q.toString();
  return get<Baggage[]>(`/baggage${qs ? `?${qs}` : ''}`);
};
export const getBaggage = (baggageId: string) => get<Baggage>(`/baggage/${baggageId}`);
export const getBaggageByTag = (tagNumber: string) => get<Baggage>(`/baggage/by-tag/${encodeURIComponent(tagNumber)}`);
export const updateBaggageStatus = (baggageId: string, status: BaggageStatus) =>
  patch<Baggage>(`/baggage/${baggageId}/status`, { status });

// ---- Platform admin: tenant onboarding, cross-tenant users, sessions, platform roles ----

/** `POST /platform-admin/tenants` - admin-provisioned tenant onboarding (self-service signup is gone). */
export interface ProvisionedTenant {
  tenant: { id: string; name: string; slug: string; status: string };
  owner: { id: string; fullName: string; email: string | null; phone: string | null; role: string };
  temporaryPassword: string;
}
export const provisionTenant = (data: { tenantName: string; tenantSlug: string; fullName: string; email: string; phone?: string }) =>
  post<ProvisionedTenant>('/platform-admin/tenants', data);

export interface Page<T> {
  items: T[];
  meta: { page: number; limit: number; total: number };
}

export interface PlatformUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  isSuperAdmin: boolean;
  platformRole: PlatformRole | null;
  createdAt: string;
  memberships: {
    role: MembershipRole;
    status: 'ACTIVE' | 'SUSPENDED';
    tenant: { id: string; name: string; slug: string };
  }[];
}
export const listPlatformUsers = (filters?: {
  tenantSlug?: string;
  role?: MembershipRole;
  status?: 'ACTIVE' | 'SUSPENDED';
  q?: string;
  page?: number;
  limit?: number;
}) => {
  const q = new URLSearchParams();
  if (filters?.tenantSlug) q.set('tenantSlug', filters.tenantSlug);
  if (filters?.role) q.set('role', filters.role);
  if (filters?.status) q.set('status', filters.status);
  if (filters?.q) q.set('q', filters.q);
  if (filters?.page) q.set('page', String(filters.page));
  if (filters?.limit) q.set('limit', String(filters.limit));
  const qs = q.toString();
  return get<Page<PlatformUser>>(`/platform-admin/users${qs ? `?${qs}` : ''}`);
};

/** A user's device/session list, as exposed by `GET /sessions/me` and `GET /platform-admin/users/:userId/sessions`. */
export interface UserSession {
  id: string;
  tenantId: string | null;
  deviceInfo: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
}
export const listMySessions = () => get<UserSession[]>('/sessions/me');
export const listUserSessions = (userId: string) => get<UserSession[]>(`/platform-admin/users/${userId}/sessions`);
export const revokeSession = (sessionId: string) => del<{ ok: boolean }>(`/sessions/${sessionId}`);

export const PLATFORM_ROLES = [
  'PLATFORM_SUPER_ADMIN',
  'PLATFORM_SUPPORT',
  'PLATFORM_FINANCE',
  'PLATFORM_KYC_REVIEWER',
  'PLATFORM_BILLING',
] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const listPlatformRoleCatalog = () => get<PlatformRole[]>('/platform-admin/roles');

export interface PlatformAdminUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  platformRole: PlatformRole | null;
  isSuperAdmin: boolean;
}
export const listPlatformAdmins = () => get<PlatformAdminUser[]>('/platform-admin/admins');
export const assignPlatformRole = (userId: string, platformRole: PlatformRole) =>
  patch<PlatformAdminUser>(`/platform-admin/admins/${userId}/role`, { platformRole });

// ---- Platform billing: plans, subscriptions, commission config, banners ----

export interface Plan {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  billingInterval: 'MONTHLY' | 'ANNUAL';
  maxBranches: number | null;
  maxVehicles: number | null;
  maxUsers: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
export const listPlans = () => get<Plan[]>('/platform/plans');
export const getPlan = (planId: string) => get<Plan>(`/platform/plans/${planId}`);
export const createPlan = (data: {
  name: string;
  description?: string;
  priceCents: number;
  billingInterval: Plan['billingInterval'];
  maxBranches?: number;
  maxVehicles?: number;
  maxUsers?: number;
}) => post<Plan>('/platform/plans', data);
export const updatePlan = (
  planId: string,
  data: Partial<{
    name: string;
    description: string;
    priceCents: number;
    billingInterval: Plan['billingInterval'];
    maxBranches: number;
    maxVehicles: number;
    maxUsers: number;
    active: boolean;
  }>,
) => patch<Plan>(`/platform/plans/${planId}`, data);
export const deletePlan = (planId: string) => del<{ id: string }>(`/platform/plans/${planId}`);

export interface TenantSubscription {
  tenantId: string;
  planId: string;
  status: 'ACTIVE' | 'CANCELED' | 'PAST_DUE';
  startedAt: string;
  renewsAt: string | null;
  canceledAt: string | null;
  plan: Plan;
}
export const assignTenantSubscription = (tenantId: string, data: { planId: string; status?: TenantSubscription['status']; renewsAt?: string }) =>
  post<TenantSubscription>(`/platform/tenants/${tenantId}/subscription`, data);
export const getOwnSubscription = () => get<TenantSubscription>('/billing/subscription');

export interface CommissionConfig {
  id: string;
  tenantId: string | null;
  ratePercentBps: number;
  flatFeeCents: number;
  createdAt: string;
  updatedAt: string;
}
export const getGlobalCommissionConfig = () => get<CommissionConfig>('/platform/commission-config');
export const upsertGlobalCommissionConfig = (data: { ratePercentBps: number; flatFeeCents?: number }) =>
  put<CommissionConfig>('/platform/commission-config', data);
export const getTenantCommissionOverride = (tenantId: string) => get<CommissionConfig>(`/platform/tenants/${tenantId}/commission-config`);
export const upsertTenantCommissionOverride = (tenantId: string, data: { ratePercentBps: number; flatFeeCents?: number }) =>
  put<CommissionConfig>(`/platform/tenants/${tenantId}/commission-config`, data);
export const deleteTenantCommissionOverride = (tenantId: string) => del<{ tenantId: string }>(`/platform/tenants/${tenantId}/commission-config`);

export interface Banner {
  id: string;
  title: string;
  imageUrl: string | null;
  linkUrl: string | null;
  audience: 'PLATFORM' | 'TENANT';
  active: boolean;
  startAt: string | null;
  endAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export const listBanners = () => get<Banner[]>('/platform/banners');
export const createBanner = (data: {
  title: string;
  imageUrl?: string;
  linkUrl?: string;
  audience: Banner['audience'];
  active?: boolean;
  startAt?: string;
  endAt?: string;
}) => post<Banner>('/platform/banners', data);
export const updateBanner = (
  bannerId: string,
  data: Partial<{ title: string; imageUrl: string; linkUrl: string; audience: Banner['audience']; active: boolean; startAt: string; endAt: string }>,
) => patch<Banner>(`/platform/banners/${bannerId}`, data);
export const deleteBanner = (bannerId: string) => del<{ id: string }>(`/platform/banners/${bannerId}`);

/** Full-page redirect target for "Sign in with Google" - never fetched via `get()`. */
export const googleAuthUrl = () => `${API_URL}/auth/google`;

// ---- Platform KYC review (cross-tenant, tenant-less platform-admin only) ----

/** A submission here IS a kyc-service KycSubject row - the platform review workflow operates
 * directly on subjects (PENDING/IN_REVIEW/APPROVED/REJECTED/NEEDS_MORE_INFO), there's no
 * separate "submission" entity. No cross-tenant submission-detail endpoint exists; the list
 * item already carries every reviewable field (reviewNote/reviewedAt/consentGivenAt). */
export interface PlatformKycSubmission {
  id: string;
  tenantId: string;
  subjectType: string;
  subjectRefId: string;
  displayName: string;
  verificationLevel: string;
  status: string;
  reviewNote: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  consentGivenAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export const listPlatformKycSubmissions = (filters?: { status?: string; tenantSlug?: string; page?: number; limit?: number }) => {
  const q = new URLSearchParams();
  if (filters?.status) q.set('status', filters.status);
  if (filters?.tenantSlug) q.set('tenantSlug', filters.tenantSlug);
  if (filters?.page) q.set('page', String(filters.page));
  if (filters?.limit) q.set('limit', String(filters.limit));
  const qs = q.toString();
  return get<Page<PlatformKycSubmission>>(`/platform-kyc/submissions${qs ? `?${qs}` : ''}`);
};
export const claimPlatformKycSubmission = (id: string) => post<PlatformKycSubmission>(`/platform-kyc/submissions/${id}/claim`);
export const decidePlatformKycSubmission = (
  id: string,
  data: { decision: 'APPROVED' | 'REJECTED' | 'NEEDS_MORE_INFO'; notes?: string },
) => post<PlatformKycSubmission>(`/platform-kyc/submissions/${id}/decision`, data);

// ---- Platform support tickets (cross-tenant, tenant-less platform-admin only) ----

export interface PlatformSupportTicket {
  id: string;
  tenantId: string;
  subject: string;
  description: string;
  category: string;
  status: string;
  priority: string;
  reporterType: string;
  bookingId: string | null;
  tripId: string | null;
  createdByUserId: string | null;
  assignedToUserId: string | null;
  createdAt: string;
  updatedAt: string;
}
export const listPlatformSupportTickets = (filters?: {
  tenantSlug?: string;
  status?: string;
  priority?: string;
  category?: string;
  page?: number;
  limit?: number;
}) => {
  const q = new URLSearchParams();
  if (filters?.tenantSlug) q.set('tenantSlug', filters.tenantSlug);
  if (filters?.status) q.set('status', filters.status);
  if (filters?.priority) q.set('priority', filters.priority);
  if (filters?.category) q.set('category', filters.category);
  if (filters?.page) q.set('page', String(filters.page));
  if (filters?.limit) q.set('limit', String(filters.limit));
  const qs = q.toString();
  return get<Page<PlatformSupportTicket>>(`/platform-support-tickets${qs ? `?${qs}` : ''}`);
};

/** `GET/PATCH /tickets/:id...` already accept a cross-tenant platform-admin caller server-side
 * (see SupportService.scopeFor) - these reuse the same tenant-facing routes, not a separate
 * platform-prefixed set. */
export interface TicketMessage {
  id: string;
  ticketId: string;
  authorUserId: string | null;
  authorLabel: string;
  body: string;
  createdAt: string;
}
export interface SupportTicketDetail extends PlatformSupportTicket {
  messages: TicketMessage[];
}
export const getSupportTicketDetail = (ticketId: string) => get<SupportTicketDetail>(`/tickets/${ticketId}`);
export const addTicketMessage = (ticketId: string, body: string) => post<TicketMessage>(`/tickets/${ticketId}/messages`, { body });
export const assignSupportTicket = (ticketId: string, assignedToUserId: string) =>
  patch<PlatformSupportTicket>(`/tickets/${ticketId}/assign`, { assignedToUserId });

// ---- Platform transactions (cross-tenant, tenant-less platform-admin only) ----

export interface PlatformTransaction {
  id: string;
  tenantId: string;
  bookingId: string;
  tripId: string;
  branchId: string | null;
  amountCents: number;
  method: 'CASH' | 'TELEBIRR' | 'CARD';
  status: 'PENDING' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  reference: string | null;
  gatewayReference: string | null;
  capturedAt: string | null;
  refundedAt: string | null;
  refundReason: string | null;
  createdAt: string;
}
export type PlatformTransactionsResult = Page<PlatformTransaction> & { summary: { count: number; totalAmountCents: number } };
export const listPlatformTransactions = (filters?: {
  tenantSlug?: string;
  status?: string;
  method?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}) => {
  const q = new URLSearchParams();
  if (filters?.tenantSlug) q.set('tenantSlug', filters.tenantSlug);
  if (filters?.status) q.set('status', filters.status);
  if (filters?.method) q.set('method', filters.method);
  if (filters?.dateFrom) q.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) q.set('dateTo', filters.dateTo);
  if (filters?.page) q.set('page', String(filters.page));
  if (filters?.limit) q.set('limit', String(filters.limit));
  const qs = q.toString();
  return get<PlatformTransactionsResult>(`/platform-transactions${qs ? `?${qs}` : ''}`);
};

// ---- Reviews (booking service) ----

export const REVIEW_STATUSES = ['PUBLISHED', 'HIDDEN'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export interface Review {
  id: string;
  tenantId: string;
  bookingId: string;
  tripId: string;
  rating: number;
  comment: string | null;
  reporterType: string;
  status: ReviewStatus;
  createdAt: string;
  booking?: { pnr: string; passengerName: string };
}
export const listReviews = (filters?: {
  tripId?: string;
  status?: ReviewStatus;
  minRating?: number;
  maxRating?: number;
  page?: number;
  limit?: number;
}) => {
  const q = new URLSearchParams();
  if (filters?.tripId) q.set('tripId', filters.tripId);
  if (filters?.status) q.set('status', filters.status);
  if (filters?.minRating !== undefined) q.set('minRating', String(filters.minRating));
  if (filters?.maxRating !== undefined) q.set('maxRating', String(filters.maxRating));
  q.set('page', String(filters?.page ?? 1));
  q.set('limit', String(filters?.limit ?? 20));
  return get<Page<Review>>(`/reviews?${q.toString()}`);
};
export const getReviewSummary = (tripId: string) =>
  get<{ tripId: string; averageRating: number | null; count: number }>(`/reviews/summary?tripId=${encodeURIComponent(tripId)}`);
export const moderateReview = (reviewId: string, status: ReviewStatus) => patch<Review>(`/reviews/${reviewId}/moderate`, { status });

// ---- Emergency incidents (compliance service) ----

export const EMERGENCY_INCIDENT_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type EmergencyIncidentSeverity = (typeof EMERGENCY_INCIDENT_SEVERITIES)[number];
export const EMERGENCY_INCIDENT_CATEGORIES = ['ACCIDENT', 'MEDICAL', 'MECHANICAL_FAILURE', 'SECURITY', 'OTHER'] as const;
export type EmergencyIncidentCategory = (typeof EMERGENCY_INCIDENT_CATEGORIES)[number];
export const EMERGENCY_INCIDENT_STATUSES = ['REPORTED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED'] as const;
export type EmergencyIncidentStatus = (typeof EMERGENCY_INCIDENT_STATUSES)[number];
export interface EmergencyIncident {
  id: string;
  tenantId: string;
  tripId: string | null;
  vehicleId: string | null;
  reporterType: 'STAFF' | 'GUEST';
  reportedByUserId: string | null;
  severity: EmergencyIncidentSeverity;
  category: EmergencyIncidentCategory;
  description: string;
  location: string | null;
  status: EmergencyIncidentStatus;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  resolutionNotes: string | null;
}
export const listEmergencyIncidents = (filters?: {
  status?: EmergencyIncidentStatus;
  severity?: EmergencyIncidentSeverity;
  category?: EmergencyIncidentCategory;
  tripId?: string;
  dateFrom?: string;
  dateTo?: string;
}) => {
  const q = new URLSearchParams();
  if (filters?.status) q.set('status', filters.status);
  if (filters?.severity) q.set('severity', filters.severity);
  if (filters?.category) q.set('category', filters.category);
  if (filters?.tripId) q.set('tripId', filters.tripId);
  if (filters?.dateFrom) q.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) q.set('dateTo', filters.dateTo);
  const qs = q.toString();
  return get<EmergencyIncident[]>(`/emergency-incidents${qs ? `?${qs}` : ''}`);
};
export const createEmergencyIncident = (data: {
  tripId?: string;
  vehicleId?: string;
  severity: EmergencyIncidentSeverity;
  category?: EmergencyIncidentCategory;
  description: string;
  location?: string;
}) => post<EmergencyIncident>('/emergency-incidents', data);
export const acknowledgeEmergencyIncident = (id: string) => patch<EmergencyIncident>(`/emergency-incidents/${id}/acknowledge`);
export const resolveEmergencyIncident = (id: string, resolutionNotes: string) =>
  patch<EmergencyIncident>(`/emergency-incidents/${id}/resolve`, { resolutionNotes });

// ---- Notifications (notification service) ----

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

export interface NotificationEventTypeRow {
  eventType: string;
  enabled: boolean;
}
export const listNotificationEventTypes = () => get<NotificationEventTypeRow[]>('/notification-event-types');
export const setNotificationEventTypeEnabled = (eventType: string, enabled: boolean) =>
  patch<NotificationEventTypeRow>(`/notification-event-types/${eventType}`, { enabled });

export interface NotificationEventRow {
  id: string;
  tenantId: string;
  eventType: string;
  payload: unknown;
  userId: string | null;
  deliveredAt: string | null;
  createdAt: string;
}
export const listNotifications = (filters?: { eventType?: string; from?: string; to?: string; page?: number; limit?: number }) => {
  const q = new URLSearchParams();
  if (filters?.eventType) q.set('eventType', filters.eventType);
  if (filters?.from) q.set('from', filters.from);
  if (filters?.to) q.set('to', filters.to);
  q.set('page', String(filters?.page ?? 1));
  q.set('limit', String(filters?.limit ?? 20));
  return get<Page<NotificationEventRow>>(`/notifications?${q.toString()}`);
};

/** Payload shape pushed over the notifications websocket gateway - see NotificationsGateway/NotificationService.publish. */
export interface NotificationSocketPayload {
  eventType: string;
  payload: unknown;
  tenantId: string;
  userId: string | null;
  occurredAt: string;
}

/** Origin (scheme+host, no path) the API is served from - used to open the notifications
 * websocket, whose `path` already encodes the `/api/v1/notifications` prefix. */
export function getApiOrigin(): string {
  return new URL(API_URL).origin;
}

/** Current bearer token (no "Bearer " prefix), for callers that need it directly (e.g. the
 * websocket handshake) rather than via the `get/post/...` helpers above. */
export function getAuthToken(): string | null {
  return authHeader ? authHeader.replace(/^Bearer\s+/, '') : null;
}
