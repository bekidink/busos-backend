-- CreateEnum
CREATE TYPE "refund_bearer" AS ENUM ('CUSTOMER', 'PLATFORM', 'TENANT');

-- CreateEnum
CREATE TYPE "refund_status" AS ENUM ('COMPLETED', 'PENDING_MANUAL');

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "branch_id" UUID,
    "payment_id" UUID,
    "amount_cents" INTEGER NOT NULL,
    "reason" TEXT,
    "bearer" "refund_bearer" NOT NULL,
    "policy_driven" BOOLEAN NOT NULL DEFAULT false,
    "refund_percent_bps" INTEGER,
    "status" "refund_status" NOT NULL DEFAULT 'COMPLETED',
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "refunds_tenant_id_booking_id_idx" ON "refunds"("tenant_id", "booking_id");

-- CreateIndex
CREATE INDEX "refunds_tenant_id_status_idx" ON "refunds"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "refunds_tenant_id_created_at_idx" ON "refunds"("tenant_id", "created_at");

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
