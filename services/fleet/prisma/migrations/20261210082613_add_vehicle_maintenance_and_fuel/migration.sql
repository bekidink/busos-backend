-- CreateEnum
CREATE TYPE "defect_severity" AS ENUM ('MINOR', 'MAJOR', 'CRITICAL');

-- CreateEnum
CREATE TYPE "defect_status" AS ENUM ('REPORTED', 'TRIAGED', 'IN_REPAIR', 'RESOLVED');

-- CreateEnum
CREATE TYPE "work_order_status" AS ENUM ('REPORTED', 'TRIAGED', 'APPROVED', 'PARTS_PENDING', 'IN_PROGRESS', 'QUALITY_CHECK', 'RETURNED_TO_SERVICE', 'CLOSED');

-- CreateTable
CREATE TABLE "vehicle_defects" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "reported_by_user_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "severity" "defect_severity" NOT NULL,
    "status" "defect_status" NOT NULL DEFAULT 'REPORTED',
    "reported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vehicle_defects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "defect_id" UUID,
    "description" TEXT NOT NULL,
    "status" "work_order_status" NOT NULL DEFAULT 'REPORTED',
    "estimated_cost_cents" INTEGER,
    "actual_cost_cents" INTEGER,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_labor" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "work_order_id" UUID NOT NULL,
    "technician_user_id" UUID,
    "hours" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_order_labor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_transactions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "driver_user_id" UUID,
    "odometer_reading" INTEGER NOT NULL,
    "quantity_liters" DOUBLE PRECISION NOT NULL,
    "unit_price_cents" INTEGER NOT NULL,
    "total_cost_cents" INTEGER NOT NULL,
    "supplier_name" TEXT,
    "receipt_reference" TEXT,
    "location" TEXT,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "anomaly_flag" BOOLEAN NOT NULL DEFAULT false,
    "anomaly_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fuel_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vehicle_defects_tenant_id_vehicle_id_idx" ON "vehicle_defects"("tenant_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "vehicle_defects_tenant_id_severity_status_idx" ON "vehicle_defects"("tenant_id", "severity", "status");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_vehicle_id_idx" ON "work_orders"("tenant_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_defect_id_idx" ON "work_orders"("tenant_id", "defect_id");

-- CreateIndex
CREATE INDEX "work_order_labor_work_order_id_idx" ON "work_order_labor"("work_order_id");

-- CreateIndex
CREATE INDEX "fuel_transactions_tenant_id_vehicle_id_occurred_at_idx" ON "fuel_transactions"("tenant_id", "vehicle_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "vehicle_defects" ADD CONSTRAINT "vehicle_defects_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_defect_id_fkey" FOREIGN KEY ("defect_id") REFERENCES "vehicle_defects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_labor" ADD CONSTRAINT "work_order_labor_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_transactions" ADD CONSTRAINT "fuel_transactions_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
