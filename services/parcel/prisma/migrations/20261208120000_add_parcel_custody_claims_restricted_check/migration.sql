-- CreateEnum
CREATE TYPE "restricted_item_check_status" AS ENUM ('NOT_CHECKED', 'PASSED', 'FLAGGED');

-- CreateEnum
CREATE TYPE "parcel_custody_event_type" AS ENUM ('PICKED_UP', 'HANDED_OFF', 'LOADED', 'UNLOADED', 'DELIVERED', 'RETURNED');

-- CreateEnum
CREATE TYPE "parcel_claim_reason" AS ENUM ('LOST', 'DAMAGED', 'DELAYED');

-- CreateEnum
CREATE TYPE "parcel_claim_status" AS ENUM ('OPEN', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SETTLED');

-- AlterTable
ALTER TABLE "parcels"
  ADD COLUMN "declared_contents" TEXT,
  ADD COLUMN "restricted_item_check" "restricted_item_check_status" NOT NULL DEFAULT 'NOT_CHECKED',
  ADD COLUMN "restricted_item_check_note" TEXT;

-- CreateTable
CREATE TABLE "parcel_custody_events" (
    "id" UUID NOT NULL,
    "parcel_id" UUID NOT NULL,
    "handled_by_user_id" UUID NOT NULL,
    "location" TEXT,
    "event_type" "parcel_custody_event_type" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "parcel_custody_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcel_claims" (
    "id" UUID NOT NULL,
    "parcel_id" UUID NOT NULL,
    "claimant_contact" TEXT NOT NULL,
    "reason" "parcel_claim_reason" NOT NULL,
    "description" TEXT NOT NULL,
    "status" "parcel_claim_status" NOT NULL DEFAULT 'OPEN',
    "settlement_amount_cents" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "parcel_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "parcel_custody_events_parcel_id_occurred_at_idx" ON "parcel_custody_events"("parcel_id", "occurred_at");

-- CreateIndex
CREATE INDEX "parcel_claims_parcel_id_idx" ON "parcel_claims"("parcel_id");

-- CreateIndex
CREATE INDEX "parcel_claims_status_idx" ON "parcel_claims"("status");

-- AddForeignKey
ALTER TABLE "parcel_custody_events" ADD CONSTRAINT "parcel_custody_events_parcel_id_fkey" FOREIGN KEY ("parcel_id") REFERENCES "parcels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_claims" ADD CONSTRAINT "parcel_claims_parcel_id_fkey" FOREIGN KEY ("parcel_id") REFERENCES "parcels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
