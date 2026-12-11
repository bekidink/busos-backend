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
    super(body.error?.message ?? `Request failed with ${status}`);
  }
}

async function request<T>(path: string, token: string | null, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  const text = await res.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, parsed as ApiErrorBody);
  return parsed as T;
}

export const get = <T>(path: string, token: string | null) => request<T>(path, token);
export const post = <T>(path: string, token: string | null, body?: unknown) =>
  request<T>(path, token, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
export const patch = <T>(path: string, token: string | null, body?: unknown) =>
  request<T>(path, token, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) });

// ---- Domain types (the shapes the gateway actually returns) ----

export interface GuestSession {
  accessToken: string;
  expiresIn: number;
  tenant: { id: string; name: string; slug: string; timezone: string };
}

export interface Stop {
  id: string;
  name: string;
  city: string;
}

export interface RouteStop {
  stopId: string;
  sequence: number;
}
export interface RouteSummary {
  id: string;
  name: string;
  code: string;
  stops: RouteStop[];
}

export interface TripSummary {
  id: string;
  routeId: string;
  departureAt: string;
  departureAtEthiopian: string;
  status: string;
  basePriceCents: number;
  currency: string;
}

export interface PromoDeal {
  code: string;
  discountBps: number;
  discountCents: number;
  validTo: string | null;
}

export interface TripSearchResult {
  tripId: string;
  routeId: string;
  routeName: string;
  departureAt: string;
  departureAtEthiopian: string;
  status: string;
  basePriceCents: number;
  currency: string;
}

export interface SeatAvailability {
  seatId: string;
  seatNumber: string;
  type: 'STANDARD' | 'VIP';
  available: boolean;
}

export interface Quote {
  amountCents: number;
  currency: string;
  breakdown: Record<string, unknown>;
}

export interface SeatBooking {
  id: string;
  seatId: string;
  seatNumber: string;
  status: string;
  holdExpiresAt: string | null;
}

export interface HoldResult {
  id: string;
  pnr: string;
  status: string;
  totalAmountCents: number;
  currency: string;
  seatBookings: SeatBooking[];
  holdExpiresAt: string;
}

export interface Ticket {
  id: string;
  seatNumber: string;
  passengerName: string;
  status: string;
  fareAmountCents: number;
}

export interface Payment {
  id: string;
  amountCents: number;
  method: string;
  status: string;
  reference: string | null;
}

export interface Booking {
  id: string;
  pnr: string;
  status: string;
  totalAmountCents: number;
  currency: string;
  passengerName: string;
  passengerPhone: string | null;
  tripId: string;
  tickets: Ticket[];
  payments: Payment[];
}

// ---- Calls ----

export const startGuestSession = (tenantSlug: string) =>
  post<GuestSession>('/auth/guest-session', null, { tenantSlug });

export interface Operator {
  id: string;
  name: string;
  slug: string;
}

export const listOperators = () => get<Operator[]>('/tenants', null);

export const listStops = (token: string) => get<Stop[]>('/stops', token);

export const listRoutes = (token: string) => get<RouteSummary[]>('/routes', token);

/** All upcoming trips tenant-wide (no route filter) - used for the homepage's "leaving soon" list. */
export const listAllTrips = (token: string) => get<TripSummary[]>('/trips', token);

export const listActivePromoCodes = (token: string) => get<PromoDeal[]>('/promo-codes/active', token);

export const searchTrips = (token: string, fromStopId: string, toStopId: string, date?: string) => {
  const params = new URLSearchParams({ fromStopId, toStopId });
  if (date) params.set('date', date);
  return get<TripSearchResult[]>(`/search/trips?${params}`, token);
};

export const getTrip = (token: string, tripId: string) =>
  get<{ id: string; routeId: string; departureAtEthiopian: string; departureAt: string; basePriceCents: number; currency: string }>(
    `/trips/${tripId}`,
    token,
  );

export const getAvailability = (token: string, tripId: string, fromStopId: string, toStopId: string) =>
  get<SeatAvailability[]>(`/trips/${tripId}/availability?fromStopId=${fromStopId}&toStopId=${toStopId}`, token);

export const getQuote = (
  token: string,
  params: { routeId: string; fromStopId: string; toStopId: string; seatCount: number; fallbackFareCentsPerSeat: number; promoCode?: string },
) => {
  const q = new URLSearchParams({
    routeId: params.routeId,
    fromStopId: params.fromStopId,
    toStopId: params.toStopId,
    seatCount: String(params.seatCount),
    fallbackFareCentsPerSeat: String(params.fallbackFareCentsPerSeat),
    ...(params.promoCode ? { promoCode: params.promoCode } : {}),
  });
  return get<Quote>(`/quote?${q}`, token);
};

export const holdSeats = (
  token: string,
  tripId: string,
  body: {
    fromStopId: string;
    toStopId: string;
    seatIds: string[];
    channel: 'ONLINE';
    passengerName?: string;
    passengerPhone?: string;
    promoCode?: string;
  },
) => post<HoldResult>(`/trips/${tripId}/seat-holds`, token, body);

export const confirmBooking = (
  token: string,
  bookingId: string,
  body: { passengerName: string; passengerPhone?: string; paymentMethod: 'CASH' | 'TELEBIRR' | 'CARD'; paymentReference?: string },
) => post<{ booking: Booking; payment: Payment; tickets: Ticket[] }>(`/bookings/${bookingId}/confirm`, token, body);

export const getBooking = (token: string, bookingId: string) => get<Booking>(`/bookings/${bookingId}`, token);
