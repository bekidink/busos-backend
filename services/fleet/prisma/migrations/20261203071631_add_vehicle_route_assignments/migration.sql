-- CreateTable
CREATE TABLE "vehicle_route_assignments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "route_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_route_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vehicle_route_assignments_tenant_id_idx" ON "vehicle_route_assignments"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_route_assignments_vehicle_id_route_id_key" ON "vehicle_route_assignments"("vehicle_id", "route_id");

-- AddForeignKey
ALTER TABLE "vehicle_route_assignments" ADD CONSTRAINT "vehicle_route_assignments_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
