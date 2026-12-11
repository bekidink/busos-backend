-- Dispatch readiness checklist: one row per item per trip, plus a dispatch-approval record on
-- the trip. Additive and backward-compatible - a pre-existing trip simply has zero
-- dispatch_checklist rows and is never auto-backfilled by this migration.

-- CreateEnum
CREATE TYPE "dispatch_checklist_item" AS ENUM ('VEHICLE_ASSIGNED', 'CREW_ASSIGNED', 'VEHICLE_INSPECTION_CLEARED', 'MANIFEST_READY', 'NO_UNRESOLVED_EXCEPTIONS');

-- CreateEnum
CREATE TYPE "dispatch_checklist_status" AS ENUM ('PENDING', 'PASSED', 'FAILED', 'NOT_APPLICABLE');

-- AlterTable
ALTER TABLE "trips" ADD COLUMN "trip_dispatch_approved_at" TIMESTAMPTZ(3);
ALTER TABLE "trips" ADD COLUMN "trip_dispatch_approved_by_user_id" UUID;

-- CreateTable
CREATE TABLE "dispatch_checklist" (
    "id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "item" "dispatch_checklist_item" NOT NULL,
    "status" "dispatch_checklist_status" NOT NULL DEFAULT 'PENDING',
    "checked_at" TIMESTAMPTZ(3),
    "checked_by_user_id" UUID,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dispatch_checklist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "dispatch_checklist_trip_id_item_key" ON "dispatch_checklist"("trip_id", "item");

-- AddForeignKey
ALTER TABLE "dispatch_checklist" ADD CONSTRAINT "dispatch_checklist_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;
