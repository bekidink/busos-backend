-- CreateEnum
CREATE TYPE "emergency_incident_severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "emergency_incident_category" AS ENUM ('ACCIDENT', 'MEDICAL', 'MECHANICAL_FAILURE', 'SECURITY', 'OTHER');

-- CreateEnum
CREATE TYPE "emergency_incident_status" AS ENUM ('REPORTED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED');

-- CreateEnum
CREATE TYPE "emergency_incident_reporter_type" AS ENUM ('STAFF', 'GUEST');

-- CreateTable
CREATE TABLE "emergency_incidents" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "trip_id" UUID,
    "vehicle_id" UUID,
    "reporter_type" "emergency_incident_reporter_type" NOT NULL DEFAULT 'STAFF',
    "reported_by_user_id" UUID,
    "severity" "emergency_incident_severity" NOT NULL DEFAULT 'MEDIUM',
    "category" "emergency_incident_category" NOT NULL DEFAULT 'OTHER',
    "description" TEXT NOT NULL,
    "location" TEXT,
    "status" "emergency_incident_status" NOT NULL DEFAULT 'REPORTED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMPTZ(3),
    "resolved_at" TIMESTAMPTZ(3),
    "resolution_notes" TEXT,

    CONSTRAINT "emergency_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "emergency_incidents_tenant_id_status_idx" ON "emergency_incidents"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "emergency_incidents_tenant_id_created_at_idx" ON "emergency_incidents"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "emergency_incidents_tenant_id_trip_id_idx" ON "emergency_incidents"("tenant_id", "trip_id");
