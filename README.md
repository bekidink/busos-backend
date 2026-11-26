# BusOS

Multi-tenant backend for scheduled intercity bus operators (Ethiopia-first), per the BusOS PRD v1.1. Built as a pnpm-workspace microservices platform, re-architected toward the PRD's own Section 18 service map (24 services in 6 layers; see "Fidelity to PRD Section 18" below for how far this build actually gets there).

## Layout

```
apps/
  gateway/        Express: pattern-matched routing table, CORS allowlist, Redis rate limiting, health aggregation
services/
  identity/       Tenants, users, staff memberships, sessions, RS256 token issuance (incl. service tokens)
  fleet/          Vehicles, seat maps, crew, compliance documents (expiry blocks assignment, PRD 6.4.3/SC-1/SC-3)
  network/        Stops, routes
  scheduling/     Schedules, trips, trip-stop timings, crew (dispatch) assignment — "Network-and-trips" in PRD terms
  inventory/      Sole writer of segment-level seat state (holds/confirms/releases)
  booking/        Bookings and tickets; orchestrates the confirmation saga across Inventory and Payment
  payment/        Payment intents/attempts and refunds only — no other domain logic
  sales/          Brokers and agents, each with a commission ledger
  finance/        Cash reconciliation, trip settlement, vehicle-owner payouts, tenant billing, revenue report
  notification/   Consumes domain events, logs SMS/email sends (gateway integration not wired)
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
- **Finance**: cashier session open/close with cash reconciliation, trip settlement (operator/vehicle-owner split), vehicle-owner payouts, tenant billing invoices, and a revenue report — all reading the Payment service's own records, never touching another service's database directly.

## Fidelity to PRD Section 18

The PRD's target is 24 services in 6 layers, phased in gradually (18.4) rather than deployed all at once. This build has 10 services + gateway, covering the shape of MVP A's "starts as" list functionally but not 1:1 by name:

| Still missing vs. the PRD map | Why it matters |
|---|---|
| Standalone **KYC** service (subject registry, verification levels, evidence vault) | Operator/crew/vehicle-owner verification is currently just document metadata in `fleet`/`identity`, no evidence storage or consent records |
| Separate **Tenant-and-org** vs. **Identity** | Currently merged into `identity` |
| **Compliance** service (rule versions, immutable audit trail) | No immutable audit log exists yet anywhere |
| **Pricing** as its own service | Fare is still a flat `basePriceCents` per trip; no fare rules/tables/discounts/promos |
| **Platform billing** split from **Finance** | Tenant invoices currently live inside `finance` |
| **Dispatch**, **Reporting**, **File storage**, **Search**, **Support**, **Parcel** as separate deployables | Each exists only as a handful of endpoints inside an adjacent service, or not at all |
| Real **Payment gateway** integration (Telebirr, etc.) | `payment` captures synchronously on creation; no webhook/async confirmation yet |

## Known, deliberate simplifications

- Refresh-token rotation updates one `Session` row in place rather than a full rotation-family reuse-detection scheme.
- Money is integer cents (ETB-scale), not a decimal-string ledger.
- No web frontend yet (`apps/web` isn't built) — everything above was verified via the HTTP API directly.

## Running locally

```bash
pnpm install
pnpm setup          # generates the RS256 keypair + service secrets, writes every .env
docker compose up -d
pnpm migrate:dev
pnpm dev            # gateway + all services, http://localhost:4000/api/v1
```
