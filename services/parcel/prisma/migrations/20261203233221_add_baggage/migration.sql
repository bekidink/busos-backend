-- CreateEnum
CREATE TYPE "baggage_status" AS ENUM ('CHECKED_IN', 'LOADED', 'UNLOADED', 'CLAIMED', 'LOST');

-- CreateTable
CREATE TABLE "baggage" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "tag_number" TEXT NOT NULL,
    "weight_kg" DOUBLE PRECISION,
    "status" "baggage_status" NOT NULL DEFAULT 'CHECKED_IN',
    "checked_in_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "baggage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "baggage_tenant_id_tag_number_key" ON "baggage"("tenant_id", "tag_number");

-- CreateIndex
CREATE INDEX "baggage_tenant_id_booking_id_idx" ON "baggage"("tenant_id", "booking_id");

-- CreateIndex
CREATE INDEX "baggage_tenant_id_trip_id_idx" ON "baggage"("tenant_id", "trip_id");
