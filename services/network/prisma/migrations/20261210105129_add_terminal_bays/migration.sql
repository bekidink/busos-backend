-- CreateEnum
CREATE TYPE "BaySlotStatus" AS ENUM ('SCHEDULED', 'OCCUPIED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "terminal_bays" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "station_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "terminal_bays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bay_slot_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bay_id" UUID NOT NULL,
    "trip_id" UUID,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "BaySlotStatus" NOT NULL DEFAULT 'SCHEDULED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bay_slot_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "terminal_bays_tenant_id_idx" ON "terminal_bays"("tenant_id");

-- CreateIndex
CREATE INDEX "terminal_bays_station_id_idx" ON "terminal_bays"("station_id");

-- CreateIndex
CREATE INDEX "bay_slot_assignments_bay_id_idx" ON "bay_slot_assignments"("bay_id");

-- CreateIndex
CREATE INDEX "bay_slot_assignments_bay_id_start_at_end_at_idx" ON "bay_slot_assignments"("bay_id", "start_at", "end_at");

-- AddForeignKey
ALTER TABLE "terminal_bays" ADD CONSTRAINT "terminal_bays_station_id_fkey" FOREIGN KEY ("station_id") REFERENCES "stops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bay_slot_assignments" ADD CONSTRAINT "bay_slot_assignments_bay_id_fkey" FOREIGN KEY ("bay_id") REFERENCES "terminal_bays"("id") ON DELETE CASCADE ON UPDATE CASCADE;
