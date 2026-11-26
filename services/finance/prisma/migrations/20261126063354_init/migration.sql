-- CreateEnum
CREATE TYPE "cashier_session_status" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "settlement_status" AS ENUM ('DRAFT', 'FINAL');

-- CreateEnum
CREATE TYPE "payout_status" AS ENUM ('PENDING', 'PAID');

-- CreateEnum
CREATE TYPE "invoice_status" AS ENUM ('OPEN', 'PAID', 'VOID');

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cashier_sessions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "opening_float_cents" INTEGER NOT NULL,
    "closing_cash_cents" INTEGER,
    "expected_cash_cents" INTEGER,
    "variance_cents" INTEGER,
    "status" "cashier_session_status" NOT NULL DEFAULT 'OPEN',
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "cashier_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_settlements" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "total_revenue_cents" INTEGER NOT NULL,
    "vehicle_owner_share_bps" INTEGER NOT NULL,
    "vehicle_owner_share_cents" INTEGER NOT NULL,
    "operator_share_cents" INTEGER NOT NULL,
    "status" "settlement_status" NOT NULL DEFAULT 'DRAFT',
    "payout_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_owner_payouts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "status" "payout_status" NOT NULL DEFAULT 'PENDING',
    "paid_at" TIMESTAMPTZ(3),
    "reference" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_owner_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_invoices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'ETB',
    "status" "invoice_status" NOT NULL DEFAULT 'OPEN',
    "paid_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "outbox_events_published_at_created_at_idx" ON "outbox_events"("published_at", "created_at");

-- CreateIndex
CREATE INDEX "cashier_sessions_tenant_id_branch_id_status_idx" ON "cashier_sessions"("tenant_id", "branch_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "trip_settlements_trip_id_key" ON "trip_settlements"("trip_id");

-- CreateIndex
CREATE INDEX "trip_settlements_tenant_id_vehicle_id_idx" ON "trip_settlements"("tenant_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "vehicle_owner_payouts_tenant_id_vehicle_id_status_idx" ON "vehicle_owner_payouts"("tenant_id", "vehicle_id", "status");

-- CreateIndex
CREATE INDEX "tenant_invoices_tenant_id_status_idx" ON "tenant_invoices"("tenant_id", "status");

-- AddForeignKey
ALTER TABLE "trip_settlements" ADD CONSTRAINT "trip_settlements_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "vehicle_owner_payouts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
