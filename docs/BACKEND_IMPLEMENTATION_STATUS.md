# BusOS Backend — Implementation Status

A description of what is actually built and running, as a companion to the [BusOS Backend Technical PRD v1.0](#) it is derived from.

Derived from BusOS Backend Technical PRD v1.0 — documents actual implementation as of 7 December 2026.

**Status:** living document. Update it as services, endpoints, and frontend surfaces change — this is a snapshot of the running system, not a frozen spec.

---

## Overview

BusOS is a multi-tenant Transportation Operating System for bus operators, built as a set of independently-owned NestJS microservices behind a single API gateway, with a Next.js admin console and a Kotlin Multiplatform mobile app (passenger + operator, in the sibling `busos-mobile` repository) as its two client surfaces.

The architecture actually implemented is: one Postgres database per service (same cluster, separate databases and login roles), one shared API gateway doing JWT verification and request routing, and a Redis Streams-based event bus with a real transactional outbox/inbox pattern connecting services that need to react to each other's state changes. This matches the PRD's "modular microservices, database-per-service, events for propagation" architecture strategy directly, rather than the monolith-first fallback the PRD also allows.

Functionally, the system covers the full booking-to-boarding lifecycle (search → quote → seat hold → booking → payment → ticket → check-in/boarding), fleet and crew operations, pricing and promotions, sales and broker commissions, finance and refunds, customer support, KYC, parcels and baggage, and a full platform-administration layer (tenant onboarding, billing/packaging, platform-wide roles, cross-tenant oversight). This is a feature-complete MVP/pilot: the business-domain surface area is broad and working end-to-end against real seeded data. Production-hardening concerns the PRD also specifies — automated test coverage, Idempotency-Key enforcement, Postgres Row-Level Security, a dedicated payment ledger, offline sync, and full observability — are the next phase of work, not yet built.

---

## Service Catalog

18 backend services plus the API gateway, each with its own Postgres database and Prisma schema.

| Service | What it owns | Key endpoints | Notes |
|---|---|---|---|
| **apps/gateway** | Routing, CORS, rate limiting, request correlation | Proxies `/api/v1/*` to the owning service per `packages/contracts`' route table | Express + `http-proxy-middleware`; per-minute rate limits (general + stricter auth-specific); supports WebSocket upgrade proxying (added for notification's websocket gateway) |
| **identity** | Users, credentials, sessions, tenants, memberships, roles, platform-admin roles, Google OAuth | `POST /auth/{register-tenant,login,refresh,logout,guest-session}`, `GET /auth/me`, `GET /auth/google(/callback)`; `GET/DELETE /sessions*`; `POST /platform-admin/tenants`, `GET /platform-admin/{users,roles,admins}`, `PATCH /platform-admin/admins/:id/role`; tenancy: `GET/POST /tenants*`, `/branches*`, `/memberships*`, `/tenants/managers*`, `/memberships/role-permissions*` | Issues RS256 JWTs; tenant-less "platform admin" session when `isSuperAdmin && !tenantId`; self-service tenant registration is now gated to platform admins only |
| **fleet** | Vehicles, seat-map templates, crew, vehicle documents | `POST/GET/PATCH/DELETE /vehicles*`, `/vehicles/:id/routes*`, `/seat-maps*`, `/crew*`, `/crew/:id/status`, `/vehicles/documents*` (with expiring-document lookup) | Crew eligibility (active status, non-expired documents) is enforced when assigning a trip's driver/conductor |
| **network** | Stops, routes, districts (geographic grouping) | `POST/GET/PATCH/DELETE /stops*`, `/routes*`, `/districts*`, `/districts/:id/{cancel,reactivate}` | Districts group stops and support a suspend/reactivate operational-disruption flag with reason tracking |
| **scheduling** | Schedules, trips, trip lifecycle, crew assignment | `POST/GET/PATCH/DELETE /trips*`, `/trips/upcoming-departures`, `POST /trips/:id/delay`, `PATCH /trips/:id/{status,assign-crew}`, `POST /schedules*`, `/schedules/:id/generate-trips` | Trip status machine includes `DELAYED` with recorded reason and actual departure/arrival timestamps; `tripType` (`PASSENGER`/`CARGO`) supports cargo/trucking trips |
| **inventory** | Seat holds/allocations, add-on service catalog | `GET /trips/:id/{availability,inventory}`, internal seat-hold/confirm/release endpoints; `POST/GET/PATCH/DELETE /add-on-services*`, `POST /add-on-services/:id/selections`, `GET /bookings/:id/add-on-selections` | Sole write authority for seat state — see [Inventory Concurrency](#inventory-concurrency-model) below |
| **booking** | Bookings, tickets, check-in/boarding, cancellation policy, refunds, reviews | `POST /bookings/:id/{confirm,cancel,refund,review}`, `GET /bookings*`, `GET/PUT /cancellation-policy`, `GET /trips/:id/{manifest,check-in/lookup,occupancy}`, `POST /trips/:id/{manifest/:ticketId/board,check-in}`, `GET/PATCH /reviews*` | Refunds carry a `bearer` (`CUSTOMER`/`PLATFORM`/`TENANT`) attribution, defaulted by whether the refund was policy-driven or manual; reviews are guest-submittable only once a trip is `COMPLETED`, one per booking |
| **payment** | Payment records, provider webhook intake, platform-wide transaction view | `POST /internal/payments*` (service-to-service), `GET /internal/{bookings/:id/payments,payments}`, `POST /webhooks/telebirr`, `GET /platform-transactions` | `platform-transactions` is strictly gated to tenant-less super-admins and aggregates across all tenants with filters + totals |
| **sales** | Brokers, agents, commission ledger | `POST/GET/PATCH /brokers*`, `/agents*`, `GET /brokers/:id/ledger`, `POST/GET /brokers/:id/commissions*`, `/commissions/summary`, `/commissions/:id/mark-paid` | Commission amount auto-computes from the broker's `commissionBps` × sale amount, or accepts a flat override |
| **finance** | Cashier sessions, settlements, payouts, revenue reporting, reconciliation | `POST /cashier-sessions/open`, `PATCH /cashier-sessions/:id/close`, `POST/GET /settlements*`, `/payouts*`, `GET /reports/revenue`, `GET /finance/{bookings,reconciliation,refunds}` | Reconciliation cross-references expected booking revenue (net of refunds) against actually-captured payments and flags discrepancies; booking filters support branch/route/date-range/passenger-name |
| **notification** | Notification event-type catalog, delivery log, live websocket push | `GET/PATCH /notification-event-types*`, `GET /notifications(/logs)`, `POST /notifications/publish` | Real Socket.IO gateway (JWT-authenticated, tenant + user rooms); `publish` is the integration point other services call to push a live toast to connected admin clients |
| **pricing** | Fare rules, fare modifiers, promo codes, quoting | `POST/GET/PATCH/DELETE /fare-rules*`, `/fare-modifiers*`, `/promo-codes*`, `GET /promo-codes/active`, `GET /quote`, internal `POST /quote` | Promo codes can be scoped to a specific route |
| **platform-billing** | Subscription plans, tenant subscriptions, commission configuration, marketing banners, tenant invoices | `POST/GET/PATCH/DELETE /platform/plans*`, `POST /platform/tenants/:id/subscription`, `GET/PUT/DELETE /platform/commission-config*` (global + per-tenant override), `POST/GET/PATCH/DELETE /platform/banners*`, `GET /banners/active`, `POST/GET/PATCH /billing/invoices*`, `GET /billing/{subscription,commission-config}` | All `/platform/*` mutation routes are platform-admin gated; tenants read their own effective plan/commission rate |
| **compliance** | Audit log, emergency/incident management | `GET /audit-log` (filterable by event type/producer/aggregate/date), `POST/GET /emergency-incidents*`, `PATCH /emergency-incidents/:id/{acknowledge,resolve}` | CRITICAL/HIGH severity incidents are written into the same audit log and published onto the real event stream for any future consumer |
| **file-storage** | Uploaded file metadata and retrieval | `GET/POST /files`, `GET /files/:id(/download)`, internal equivalents | Used by other services (e.g. network's Stop images) via an internal service-to-service call |
| **kyc** | KYC/verification subjects, review workflow | `POST/GET /subjects*`, `POST /subjects/:id/{consent,evidence}`, `PATCH /subjects/:id/review`; `GET /platform-kyc/submissions`, `POST /platform-kyc/submissions/:id/{claim,decision}` | Review workflow: `PENDING → IN_REVIEW → APPROVED/REJECTED/NEEDS_MORE_INFO`, with a full audit trail of status changes |
| **support** | Support tickets, cross-tenant oversight, no-show reports | `POST/GET /tickets*` (incl. guest creation), `GET/POST/PATCH /tickets/:id/{messages,status,assign}`, `GET /platform-support-tickets`, `POST/GET /no-show-reports` | Platform admins can view, respond to, and reassign tickets across every tenant |
| **parcel** | Cargo/freight parcels, passenger baggage | `POST/GET/PATCH /parcels*`, `POST/GET/PATCH /baggage*`, `GET /baggage/by-tag/:tagNumber` | Baggage has its own tag-numbered lifecycle (`CHECKED_IN → LOADED → UNLOADED → CLAIMED`, or `LOST` at any point before claimed), separate from freight parcels |
| **search** | Public trip search projection | `GET /search/trips` | Thin read-projection service; not deeply audited this pass for revalidation behavior against owning services |

---

## Architecture as Built

**Request flow.** `Client → apps/gateway (CORS, rate limiting, correlation ID) → JWT verification + tenant resolution → proxy to owning service → service's own authorization guard → service-owned Postgres database.` The gateway resolves which backend to proxy to via a routing table built into `@busos/contracts` (consumed as its compiled `dist` output, not source — a new top-level path prefix requires both a routing-table entry and a package rebuild).

**Database-per-service.** `infrastructure/docker/postgres/init.sql` provisions one Postgres login role and one database per service (`<name>_svc` / database `<name>`), each with `REVOKE ALL ON DATABASE ... FROM PUBLIC` — a real, enforced isolation boundary, not just a convention. Every service's Prisma schema is scoped to its own database; there are no cross-database foreign keys anywhere in the codebase. Cross-service references are plain opaque UUID columns (e.g. `Broker.branchId`, `Baggage.bookingId`, `District` ↔ `Stop.districtId`), validated either implicitly (the referenced service is the source of truth) or via an explicit internal service-to-service call where correctness requires it (e.g. resolving a `tenantSlug` to a `tenantId`).

**Events.** This is a genuine transactional outbox/inbox implementation (`packages/common/src/events/{envelope,outbox,consumer}.ts`), not a toy:
- A domain change and its corresponding `outbox_events` row are written in the same database transaction (no dual-write race).
- `OutboxRelay` polls each service's outbox table with `SELECT ... FOR UPDATE SKIP LOCKED`, publishes to a shared Redis Stream (`busos:events`), and only marks the row published after a successful publish.
- `StreamConsumer` on the receiving side uses a real Redis consumer group plus a per-service `processedEvent` inbox table, so a redelivered event is a no-op rather than a duplicate side effect.
- The event envelope (`packages/contracts/src/envelope.ts`) carries `eventId, eventType, schemaVersion, occurredAt, producer, aggregateId, correlationId, data`.

The event catalog currently covers ticket issuance, booking cancellation, trip departure/completion, cashier-session closure, and emergency-incident reporting — a working core, with room to extend as more state changes (refunds, KYC decisions, commission payouts) are wired in.

---

## Multi-Tenancy & Auth as Built

Tenant identity is resolved exclusively from a verified RS256 JWT claim — never from a client-supplied header or body field. The shared decorator model in `packages/common/src/auth/decorators.ts` gives every service a consistent vocabulary:

- `@Roles(...)` — restricts a route to specific tenant membership roles (`OWNER`, `ADMIN`, `DISPATCHER`, `CASHIER`, `CONDUCTOR`, `DRIVER`).
- `@AllowGuest()` — permits a tenant-scoped but unauthenticated-passenger token through (used for guest booking, reviews, ticket issue-reporting, no-show reporting).
- `@CurrentTenantId()` / `@CurrentUser()` — inject the verified tenant/user context into a handler.
- `@Internal(...allowedServices)` — gates a route to service-to-service calls carrying a separate signed internal-audience token, distinct from end-user tokens.
- `isSuperAdmin && !tenantId` on the resolved user is the standing pattern for a genuine, cross-tenant **platform administrator** session (as opposed to a tenant-scoped `OWNER` who merely has `isSuperAdmin` set on their membership).

A tenant-scoped `RolePermission` catalog (14 permission strings — `MANAGE_STAFF`, `MANAGE_FLEET`, `VIEW_FINANCE`, etc.) backs role-based nav/route gating in the admin frontend, with sensible defaults per role (`OWNER`/`ADMIN` hold everything; `DISPATCHER`/`CASHIER`/`CONDUCTOR`/`DRIVER` hold a reduced set).

Tenant scoping itself is enforced entirely in application code (`where: { tenantId }` on every query, driven by the verified token) — Postgres Row-Level Security is not in use anywhere in the schema. This is a deliberate, documented simplification rather than an oversight; see Known Limitations.

---

## Inventory Concurrency Model

Seat-hold correctness — the PRD's central invariant — is implemented and working as a real transactional lock, not an optimistic check or a Redis-based lock:

```
services/inventory/src/inventory.service.ts
  $transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "trip_seats"
      WHERE "trip_id" = ${tripId}::uuid AND "seat_id" = ${seatId}::uuid FOR UPDATE`;
    // ...overlap check + hold insert happen inside the same locked transaction
  })
```

Two concurrent requests for the same seat genuinely serialize on the Postgres row lock acquired by `FOR UPDATE`; one request's transaction commits the hold, the other observes the resulting state and is rejected (`409 seat_unavailable`). Hold expiry is checked against server time at confirmation — a cleanup worker reaping stale holds is housekeeping, not the source of truth for whether a hold is still valid. Redis is not involved in this path at all. This directly satisfies the PRD's requirement to avoid relying on Redis locks for correctness, using the "transactionally-locked allocation model with equivalent guarantees" alternative the PRD explicitly allows in place of a database range-exclusion constraint.

---

## Payment & Finance as Built

`services/payment` models a single `Payment` record per transaction (amount, currency, method, status, tenant/booking references, provider metadata), rather than the PRD's fuller `PaymentIntent`/`PaymentAttempt`/`Capture`/`Reversal`/`JournalEntry` decomposition. This is the right level of complexity for the current cash + TeleBirr-webhook payment paths actually in use, and keeps reconciliation straightforward at today's scale.

On top of that, this build added a proper refund and reconciliation layer:

- `services/booking`'s new `Refund` model records who bears the cost of each refund — `CUSTOMER`, `PLATFORM`, or `TENANT` — defaulting sensibly based on whether the refund was computed from the tenant's own cancellation-policy tiers (defaults to `TENANT`, since it's the tenant's own configured policy and revenue) or issued manually as a goodwill gesture outside policy (defaults to `PLATFORM`), with an explicit override always available.
- `GET /cancellation-policy` / `PUT /cancellation-policy` lets each tenant configure tiered refund percentages by hours-before-departure.
- `services/finance`'s `GET /finance/reconciliation` cross-references expected booking revenue (confirmed bookings, net of refunds) against actually-captured payments for a date range and branch, and flags a discrepancy when the two diverge beyond a cent-level tolerance.
- `GET /finance/refunds` gives a tenant-wide view of refunds with bearer totals, and `GET /finance/bookings` supports filtering by branch, route, date range, and passenger name.

---

## Platform Administration Surface

A full cross-tenant platform-operator layer, distinct from any individual tenant's own admin experience:

- **Tenant onboarding** — platform admins provision new tenants (`POST /platform-admin/tenants`), receiving a one-time temporary owner password; public self-service tenant registration has been closed.
- **Billing & packaging** — subscription plans with feature limits, per-tenant subscription assignment, a global commission rate with per-tenant overrides, and a marketing banner system (platform-wide or tenant-targeted).
- **KYC review** — a claim-then-decide workflow (`PENDING/IN_REVIEW → APPROVED/REJECTED/NEEDS_MORE_INFO`) with a full audit trail, queued and filterable across all tenants.
- **Cross-tenant support** — platform staff can view, respond to, and reassign any tenant's support tickets.
- **Platform transactions** — a strictly-gated, cross-tenant payment ledger view with filters and totals.
- **Platform roles, sessions, and users** — a platform-scoped role catalog (`PLATFORM_SUPER_ADMIN`, `PLATFORM_SUPPORT`, `PLATFORM_FINANCE`, `PLATFORM_KYC_REVIEWER`, `PLATFORM_BILLING`), active-session listing and revocation per user, and a searchable directory of every user across every tenant.
- **Google OAuth** — a working `GET /auth/google` → `GET /auth/google/callback` route pair that matches an existing user by verified email and issues a normal session; it requires a real Google OAuth application's client ID/secret to exercise end-to-end in a given environment, and the callback currently returns the session as JSON rather than completing a browser redirect into the admin app.

---

## Frontend

`apps/admin` is a Next.js 15 (App Router) application using shadcn/ui on Base UI primitives, TanStack Query + TanStack Table v8, and react-hook-form + Zod for forms.

**Full route inventory** (`app/(dashboard)/*`):

`/` (dashboard home, with date-ranged revenue/trip-status charts), `/login`, `/network`, `/districts` (+ `/districts/[districtId]`), `/fleet`, `/trips` (+ `/trips/[tripId]`), `/pricing`, `/sales` (+ `/sales/brokers/[brokerId]`), `/finance`, `/billing`, `/support`, `/kyc`, `/parcels`, `/baggage`, `/add-ons`, `/compliance`, `/staff`, `/permissions`, `/branches`, `/reports`, `/cancellation-policy`, `/walk-in`, `/check-in`, `/reviews`, `/emergency-incidents`, `/notifications`, and the platform surface: `/platform`, `/platform-dashboard`, `/platform/onboard-tenant`, `/platform/users`, `/platform/roles`, `/platform/sessions`, `/platform/billing`, `/platform/kyc`, `/platform/support`, `/platform/transactions`.

Notable cross-cutting mechanisms actually wired in:

- **Role-based nav and route gating** — the sidebar and route access both consult the tenant's effective `RolePermission` set (fetched once, cached), so a `DISPATCHER`/`CASHIER`/`CONDUCTOR`/`DRIVER` account only sees and can reach pages their role is permitted to use; `OWNER`/`ADMIN` and platform-admin accounts are unaffected.
- **Live websocket notifications** — a `NotificationListener` component maintains a Socket.IO connection (JWT-authenticated) and surfaces incoming events as toasts in real time, backed by notification-service's event-type catalog and publish endpoint.
- **Dashboard analytics** — both the tenant dashboard and the platform dashboard render real charts (revenue/trips-over-time, transactions-by-tenant, KYC/ticket/incident counts) computed client-side from the existing filtered list endpoints, with a date-range control.
- **Detail pages** — dedicated full-page views exist for trips, districts, and brokers (replacing what had been stacked dialogs); other entities use consolidated edit dialogs.

---

## Known Limitations

Stated as current scope, not defects — this is where the system's edges are today:

- No automated test suite exists yet (no unit, integration, concurrency, or end-to-end tests); correctness has been established by direct source review and live manual verification.
- No `Idempotency-Key` header support on any state-changing endpoint.
- No Postgres Row-Level Security — tenant isolation is application-layer only, with no database-level second layer of defense.
- No OpenAPI specifications are generated or served for any service.
- Pagination is offset-based (`skip`/`take`), not cursor-based.
- `services/payment` models a single `Payment` entity rather than a full Intent/Capture/Reversal/Ledger decomposition.
- Offline sync and device trust (signed offline seat allocations, offline command batches) are not built.
- No MFA and no certificate-based service-to-service identity (mTLS) — internal calls use a shared signed service-token audience.
- A small number of internal cross-service lookups (kyc, payment, support → identity, to resolve a tenant slug) currently forward the calling user's own bearer token rather than using a dedicated internal endpoint.
- No OpenTelemetry instrumentation, CI pipeline, or dead-letter queue for the event stream yet.

---

## Appendix: Technology Baseline Actually Used

| Concern | In use |
|---|---|
| Language/runtime | TypeScript on Node.js |
| HTTP framework | NestJS, consistently across every service |
| Primary database | PostgreSQL, one database per service |
| ORM | Prisma, with one hand-written raw-SQL `FOR UPDATE` lock for inventory's critical concurrency path |
| Cache / event transport | Redis — used for caching, session revocation, and as the event-stream transport (Redis Streams), never as the inventory correctness mechanism |
| Object storage | A dedicated `file-storage` service backing uploads |
| Deployment | Docker Compose |
| Admin frontend | Next.js 15, shadcn/ui, TanStack Query/Table, react-hook-form + Zod |
| Mobile | Kotlin Multiplatform (passenger + operator apps), separate repository at `busos-mobile` |
