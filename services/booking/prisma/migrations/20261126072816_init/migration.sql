-- CreateEnum
CREATE TYPE "booking_channel" AS ENUM ('COUNTER', 'ONLINE', 'AGENT');

-- CreateEnum
CREATE TYPE "booking_status" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ticket_status" AS ENUM ('ISSUED', 'BOARDED', 'CANCELLED');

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
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "branch_id" UUID,
    "broker_id" UUID,
    "agent_id" UUID,
    "pnr" TEXT NOT NULL,
    "channel" "booking_channel" NOT NULL,
    "status" "booking_status" NOT NULL DEFAULT 'PENDING',
    "passenger_name" TEXT NOT NULL,
    "passenger_phone" TEXT,
    "total_amount_cents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'ETB',
    "created_by_user_id" UUID,
    "cancellation_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tickets" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "seat_booking_id" UUID NOT NULL,
    "passenger_name" TEXT NOT NULL,
    "seat_number" TEXT NOT NULL,
    "fare_amount_cents" INTEGER NOT NULL,
    "status" "ticket_status" NOT NULL DEFAULT 'ISSUED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "outbox_events_published_at_created_at_idx" ON "outbox_events"("published_at", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_pnr_key" ON "bookings"("pnr");

-- CreateIndex
CREATE INDEX "bookings_tenant_id_trip_id_idx" ON "bookings"("tenant_id", "trip_id");

-- CreateIndex
CREATE INDEX "bookings_tenant_id_broker_id_idx" ON "bookings"("tenant_id", "broker_id");

-- CreateIndex
CREATE INDEX "bookings_tenant_id_agent_id_idx" ON "bookings"("tenant_id", "agent_id");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_seat_booking_id_key" ON "tickets"("seat_booking_id");

-- CreateIndex
CREATE INDEX "tickets_booking_id_idx" ON "tickets"("booking_id");

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
