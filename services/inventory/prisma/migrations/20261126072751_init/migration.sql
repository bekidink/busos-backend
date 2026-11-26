-- CreateEnum
CREATE TYPE "seat_type" AS ENUM ('STANDARD', 'VIP');

-- CreateEnum
CREATE TYPE "seat_booking_status" AS ENUM ('HELD', 'CONFIRMED', 'CANCELLED');

-- CreateTable
CREATE TABLE "trip_seats" (
    "id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "seat_id" UUID NOT NULL,
    "seat_number" TEXT NOT NULL,
    "type" "seat_type" NOT NULL DEFAULT 'STANDARD',

    CONSTRAINT "trip_seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seat_bookings" (
    "id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "seat_id" UUID NOT NULL,
    "from_stop_sequence" INTEGER NOT NULL,
    "to_stop_sequence" INTEGER NOT NULL,
    "status" "seat_booking_status" NOT NULL DEFAULT 'HELD',
    "hold_expires_at" TIMESTAMPTZ(3),
    "booking_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "seat_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "trip_seats_trip_id_seat_id_key" ON "trip_seats"("trip_id", "seat_id");

-- CreateIndex
CREATE INDEX "seat_bookings_trip_id_seat_id_status_idx" ON "seat_bookings"("trip_id", "seat_id", "status");

-- CreateIndex
CREATE INDEX "seat_bookings_booking_id_idx" ON "seat_bookings"("booking_id");
