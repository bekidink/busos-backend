# BusOS

Multi-tenant backend for scheduled intercity bus operators (Ethiopia-first), per the BusOS PRD v1.1. Built as a pnpm-workspace microservices platform — gateway + per-domain services + shared packages — mirroring the architecture of this account's other platform, `uboce` (RS256 service-to-service auth, transactional outbox -> Redis Streams -> idempotent consumers, database-per-service, Express+helmet+rate-limited gateway).

## Layout

```
apps/
  gateway/        Express: routing table, CORS allowlist, Redis rate limiting, health aggregation
services/
  identity/       Tenants, users, staff memberships, sessions, RS256 token issuance (incl. service tokens)
  fleet/          Vehicles, seat maps, crew, compliance documents
  network/        Stops, routes
  scheduling/     Schedules, trips, the seat-inventory/booking engine, tickets, payments
  finance/        Cash reconciliation, trip settlement, vehicle-owner payouts, tenant billing
  notification/   Consumes domain events, logs SMS/email sends (gateway integration not wired)
packages/
  common/         Auth (RS256 verify/guard), errors, env, bootstrap, outbox/stream events, Ethiopian calendar, ...
  contracts/      Service route table, roles, event catalog, cross-service DTOs
```

Each service owns its own Postgres database (role-isolated) and verifies JWTs locally against identity's public key — no per-request network call to identity. Scheduling is deliberately the one service that owns both "trips" and "booking": seat holds, segment-overlap checks and ticket/payment confirmation all happen in one transaction, which would otherwise need a distributed transaction for no real benefit.

## What's implemented and verified end-to-end (through the gateway, not just unit-level)

- **Auth & tenancy**: tenant self-registration, login/refresh/logout (session revocation via Redis), staff memberships with 6 roles, RS256 access tokens carrying tenant/role/branch claims, short-lived service-to-service tokens (`POST /internal/token`, never reachable through the gateway).
- **Network & fleet**: stops, ordered routes, seat maps (auto-generated grid), vehicles, crew, vehicle/crew compliance documents with an expiring-soon query (Release 1).
- **Scheduling**: recurring schedule templates + generated or ad hoc trips, each snapshotting its route and seat map from network/fleet via internal service calls (only at trip-creation time, never on the booking hot path), with a trip state machine (`SCHEDULED -> BOARDING -> DEPARTED -> COMPLETED`, cancellable).
- **The seat-inventory engine** — segment-level availability (`[fromStopSequence, toStopSequence)` ranges, not whole-trip seat locking), made concurrency-safe by `SELECT ... FOR UPDATE` on a single per-(trip,seat) lock row inside the hold transaction. Verified under a 5-way concurrent hold race on the same seat/segment: exactly 1 request won, the other 4 got `409`.
- **Booking lifecycle**: hold -> confirm (payment + ticket issuance) -> cancel, with broker/agent channel support (`channel: COUNTER | ONLINE | AGENT`, optional `brokerId`).
- **Partner network**: broker registration with a commission rate (basis points), and a per-broker ledger (`GET /brokers/:id/ledger`) computing commission owed from their confirmed bookings in a period.
- **Dispatch**: `PATCH /trips/:id/assign-crew` assigns a driver/conductor, validated against fleet's crew records (right role, active status) via an internal call. A trip's passenger manifest (`GET /trips/:id/manifest`) and seat occupancy (`GET /trips/:id/occupancy`) are queryable, and a conductor can mark a ticket boarded.
- **Dual clock/calendar**: trip responses carry `departureAtEthiopian` alongside the Gregorian `departureAt` (pure Julian-day arithmetic, no ICU dependency).
- **Event-driven side effects**: confirming a booking writes a `ticket.issued` row to scheduling's own `outbox_events` table inside the same transaction; a background relay publishes it to a Redis Stream; notification's consumer group dedupes against its own inbox and logs the "SMS" — verified firing end-to-end through a real booking.
- **Finance**: cashier session open/close with cash reconciliation (finance calls scheduling's internal payments API, never touches scheduling's database directly), trip settlement sheets (operator/vehicle-owner split by basis points, computed from scheduling's actual captured payments), vehicle-owner payouts aggregating un-paid-out settlements, the platform's own tenant billing invoices, and a revenue report by payment method/branch.

## Known, deliberate simplifications

- Refresh-token rotation updates one `Session` row in place rather than a full rotation-family reuse-detection scheme.
- Money is integer cents (ETB-scale), not a decimal-string ledger — fine for this market, not multi-currency-FX-grade.
- `notification`'s "send" is a logged stub; no real SMS/Telebirr/email gateway is wired up yet.
- No web frontend yet (`apps/web` isn't built) — everything above was verified via the HTTP API directly.

## Not built yet (later PRD phases)

MVP B depth (self-service broker portal, full multi-channel online booking UX), Release 1 remainder (dispatch board, driver/crew app), Release 2 (scale/offline-sync hardening — the microservices split itself addresses some of this structurally), Release 3 (demand forecasting, dynamic pricing, any ML-driven feature).

## Running locally

```bash
pnpm install
pnpm setup          # generates the RS256 keypair + service secrets, writes every .env
docker compose up -d
pnpm migrate:dev
pnpm dev            # gateway + all services, http://localhost:4000/api/v1
```
