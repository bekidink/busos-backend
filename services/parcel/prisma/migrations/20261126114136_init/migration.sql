-- CreateEnum
CREATE TYPE "parcel_status" AS ENUM ('BOOKED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED');

-- CreateTable
CREATE TABLE "parcels" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "tracking_code" TEXT NOT NULL,
    "sender_name" TEXT NOT NULL,
    "sender_phone" TEXT NOT NULL,
    "receiver_name" TEXT NOT NULL,
    "receiver_phone" TEXT NOT NULL,
    "from_stop_id" UUID NOT NULL,
    "to_stop_id" UUID NOT NULL,
    "weight_kg" DOUBLE PRECISION NOT NULL,
    "declared_value_cents" INTEGER NOT NULL DEFAULT 0,
    "fee_cents" INTEGER NOT NULL,
    "status" "parcel_status" NOT NULL DEFAULT 'BOOKED',
    "booked_by_user_id" UUID,
    "delivered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "parcels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "parcels_tracking_code_key" ON "parcels"("tracking_code");

-- CreateIndex
CREATE INDEX "parcels_tenant_id_trip_id_idx" ON "parcels"("tenant_id", "trip_id");
