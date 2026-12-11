# BusOS

Multi-tenant backend for scheduled intercity bus operators (Ethiopia-first), per the BusOS PRD v1.1. Built as a pnpm-workspace microservices platform, re-architected toward the PRD's own Section 18 service map (24 services in 6 layers; see "Fidelity to PRD Section 18" below for how far this build actually gets there).

## Layout

```
apps/
  gateway/        Express: pattern-matched routing table, CORS allowlist, Redis rate limiting, health aggregation
  web/            Next.js - public passenger booking site (search, seat picker, checkout, confirmation)
  admin/          Next.js - operator back-office (network, fleet, trips/dispatch, pricing, finance, support, KYC, ...)
services/
  identity/       Tenants, users, staff memberships, sessions, RS256 token issuance (incl. service tokens)
  fleet/          Vehicles, seat maps, crew, compliance documents (expiry blocks assignment, PRD 6.4.3/SC-1/SC-3)
  network/        Stops, routes
  scheduling/     Schedules, trips, trip-stop timings, crew (dispatch) assignment — "Network-and-trips" in PRD terms
  inventory/      Sole writer of segment-level seat state (holds/confirms/releases)
  booking/        Bookings and tickets; orchestrates the confirmation saga across Inventory and Payment
  payment/        Payment intents/attempts and refunds only — no other domain logic
  sales/          Brokers and agents, each with a commission ledger
  finance/        Cash reconciliation, trip settlement, vehicle-owner payouts, revenue report
  notification/   Consumes domain events, logs SMS/email sends (gateway integration not wired)
  pricing/        Fare rules per route and promo codes; quotes Booking a fare, falling back to the trip's flat price
  platform-billing/ The platform's own tenant subscription invoices (split out of finance)
  compliance/     Immutable audit trail, built by consuming the shared event stream (no instrumentation elsewhere)
  file-storage/   Small object store (local disk) for evidence/attachments other services hold
  kyc/            Subject registry, verification levels and evidence vault
  support/        Passenger/staff support ticketing (standalone, calls nothing)
  parcel/         Small-package shipments riding on a trip's own capacity
  search/         Trip search aggregator over network + scheduling, cached briefly in Redis
packages/
  common/         Auth (RS256 verify/guard), errors, env, bootstrap, outbox/stream events, Ethiopian calendar, ...
  contracts/      Service route table (pattern-matched), roles, event catalog, cross-service DTOs
```

Each service owns its own Postgres database (role-isolated) and verifies JWTs locally against identity's public key — no per-request network call to identity. The gateway's route table matches `:param` path patterns in declared order (first match wins), so a specific sub-route (e.g. `/trips/:id/availability` → inventory) can be split from the general one it sits under (`/trips` → scheduling) even though they share a prefix.

## What's implemented and verified end-to-end (through the gateway, not just unit-level)

- **Auth & tenancy**: tenant self-registration, login/refresh/logout (session revocation via Redis), staff memberships with 6 roles, RS256 access tokens carrying tenant/role/branch claims, short-lived service-to-service tokens (`POST /internal/token`, never reachable through the gateway).
- **Network, fleet & dispatch**: stops, ordered routes, seat maps, vehicles, crew, and — a real P0 safety requirement, not just a label — vehicle/crew assignment is blocked outright when a compliance document (insurance, roadworthiness, libre, license) has expired, checked via a cross-service call at both trip-creation and crew-assignment time.
- **The seat-inventory engine** (now its own `inventory` service, the PRD's literal "sole writer of seat state") — segment-level availability (`[fromStopSequence, toStopSequence)` ranges), concurrency-safe via `SELECT ... FOR UPDATE` on a per-(trip,seat) lock row. Verified under a 5-way concurrent hold race: exactly 1 winner, the other 4 get a real `409` (propagated correctly across the Booking→Inventory service hop, not flattened into a 500 — see the `rethrowInternalError` fix in `@busos/common`).
- **The booking confirmation saga** (PRD 18.3, implemented in `booking`): hold seats in Inventory → capture payment in Payment → confirm seats in Inventory → issue tickets → emit `ticket.issued`. Failure steps are real compensating actions: a failed hold deletes the orphaned PENDING booking; a seat-confirm failure after payment capture triggers an actual refund call, not just a comment saying it should.
- **Partner network** (`sales`): broker and agent registration with a commission rate, and a per-broker/per-agent ledger computed from the booking service's own confirmed-bookings data via an internal call.
- **Dispatch**: crew assignment (co-deployed with Network-and-trips per PRD 18.4), passenger manifest, seat occupancy, and ticket boarding, all in `booking` since that's where Ticket data actually lives.
- **Dual clock/calendar**: trip responses carry `departureAtEthiopian` alongside the Gregorian `departureAt` (pure Julian-day arithmetic, no ICU dependency).
- **Event-driven side effects**: confirming a booking writes `ticket.issued` to Booking's own `outbox_events` table inside the same local transaction; a relay publishes it to a Redis Stream; notification's consumer group dedupes against its own inbox and logs the "SMS" — verified firing end-to-end through a real booking.
- **Finance**: cashier session open/close with cash reconciliation, trip settlement (operator/vehicle-owner split), vehicle-owner payouts, and a revenue report — all reading the Payment service's own records, never touching another service's database directly.
- **Pricing**: fare rules (base + per-km) per route and promo codes (bps/flat discount, redemption limits); Booking's `holdSeats` calls Pricing for a real quote and falls back to the trip's flat `basePriceCents` when no rule exists for the route, or when Pricing is unreachable (an invalid promo code is still surfaced to the caller, never silently swallowed by the fallback).
- **Platform billing**: the platform's own tenant subscription invoices, split out of `finance` so operator money and platform-SaaS money are never in the same service.
- **Compliance**: an immutable audit trail built purely by subscribing to the event stream every other service already publishes to — no instrumentation was added anywhere else to make this possible.
- **File storage**: a small local-disk object store (metadata in Postgres, bytes on disk under `STORAGE_ROOT`); upload/download are tenant-scoped, plus an internal read-only path for KYC/Support to fetch a file by id with a service token.
- **KYC**: a subject registry (operator staff/crew/vehicle owner, each an opaque reference into the service that actually owns that person) with verification level, evidence attached via File storage, and a consent gate — `review` refuses to approve a subject that hasn't recorded consent yet. Verified live: evidence upload confirms the file exists in File storage before attaching it; approval is blocked until consent is given, then succeeds once it is.
- **Support**: ticketing with a message thread, assignment and status transitions (OPEN → IN_PROGRESS → RESOLVED/CLOSED). Verified live end-to-end (create → message → assign → resolve).
- **Parcel**: small-package shipments against a trip's own capacity (never touches seat inventory), with a flat per-kg fee and a BOOKED → IN_TRANSIT → DELIVERED/CANCELLED status machine.
- **Search**: aggregates `network` (which routes connect two stops, in order) and `scheduling` (which trips exist for that route on a date) into one ranked result, cached briefly in Redis - exists as its own deployable so query shape and caching can evolve independently of either upstream service.
- **Payment gateway realism**: CASH still captures on the spot (nothing to call out to), but TELEBIRR/CARD now go through a real signature-verified webhook path (`PaymentGatewayService` + `POST /webhooks/telebirr`, HMAC-SHA256, timing-safe comparison, idempotent on an already-settled payment, amount-mismatch rejected) - no live Telebirr credentials exist in this environment, so the "gateway call" simulates the round trip locally, but the verification code is exactly what a real integration would run.
- **Guest (passenger) sessions**: a new token kind (`POST /auth/guest-session`, tenant-scoped by slug, no staff membership) lets the public booking site act without an account. Guests are allow-listed per route via `@AllowGuest()` - every route without it rejects a guest token outright, even ones with no `@Roles` check at all, so adding a new read endpoint never accidentally opens it to the public. Wired onto: search, stop/route lookup, trip lookup/availability, fare quotes, and the booking hold/confirm/cancel/get flow.
- **Two frontends**: `apps/web` (passenger booking site - enter an operator code, search, pick seats, pay, get a PNR) and `apps/admin` (staff back-office - network, fleet, trip/dispatch management with a counter-booking panel, pricing, sales, finance, platform billing, support, KYC review, parcels, and the compliance audit log), both Next.js + TypeScript + Tailwind, calling the gateway directly from the browser.

## Fidelity to PRD Section 18

The PRD's target is 24 services in 6 layers, phased in gradually (18.4) rather than deployed all at once. This build has 18 services + gateway:

| Still missing vs. the PRD map | Why it matters |
|---|---|
| Separate **Tenant-and-org** vs. **Identity** | Currently merged into `identity` - registration, staff memberships and auth all live in one service. A real split needs care: registration currently creates the tenant and its first OWNER user in one local transaction, which would become a cross-service saga. |
| **Dispatch** and **Reporting** as separate deployables | Dispatch (crew assignment, manifest, occupancy, boarding) is co-deployed in `scheduling`/`booking`; Reporting is just the revenue report inside `finance`. Both are deliberately deferred, not forgotten: pulling Dispatch out means touching the already-verified booking saga, so it gets its own careful pass rather than being rushed in alongside everything else this round. |
| Full **Telebirr integration** | The webhook path is real (signature verification, idempotency, amount check) but nothing calls a live Telebirr API - there are no credentials for that in this environment. |

Closed previously: **Pricing**, **Platform billing**, **Compliance**.
Closed this round: **KYC**, **File storage**, **Support**, **Parcel**, **Search**, and the payment gateway webhook path.

## Known, deliberate simplifications

- Refresh-token rotation updates one `Session` row in place rather than a full rotation-family reuse-detection scheme.
- Money is integer cents (ETB-scale), not a decimal-string ledger.
- The admin app's reach into each service is intentionally uneven: Network/Fleet/Trips/Dispatch are full CRUD with a real counter-booking flow; Finance/Pricing/Sales are working basic CRUD; Support/KYC/Parcels/Compliance/Billing are single-page list-and-act views rather than deep workflows. All of it calls real endpoints - nothing is mocked - but some screens are intentionally thinner than others.
- Both frontends call the gateway directly from the browser with a bearer token kept in `localStorage` (admin, long-lived) or `sessionStorage` (web, per guest session) - no SSR auth, no httpOnly cookies. Fine for this stage; revisit before any production exposure.

## Running locally

```bash
pnpm install
pnpm setup          # generates the RS256 keypair + service secrets, writes every .env
docker compose up -d
pnpm migrate:dev
pnpm dev            # gateway + all services, http://localhost:4000/api/v1
pnpm dev:frontend   # web (passenger site) on :3010, admin (back-office) on :3011
```
