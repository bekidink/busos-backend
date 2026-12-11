-- CreateEnum
CREATE TYPE "lost_property_status" AS ENUM ('REPORTED', 'CLAIMED', 'DISPOSED');

-- CreateEnum
CREATE TYPE "call_direction" AS ENUM ('INBOUND', 'OUTBOUND');

-- AlterTable: SLA due-date/escalation tracking on tickets
ALTER TABLE "support_tickets" ADD COLUMN "due_at" TIMESTAMPTZ(3);
ALTER TABLE "support_tickets" ADD COLUMN "escalation_level" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "support_tickets" ADD COLUMN "escalated_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "customer_profiles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "contact_preferences" JSONB NOT NULL DEFAULT '{}',
    "marketing_consent" BOOLEAN NOT NULL DEFAULT false,
    "consent_updated_at" TIMESTAMPTZ(3),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lost_property_reports" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "trip_id" UUID,
    "description" TEXT NOT NULL,
    "found_location" TEXT,
    "status" "lost_property_status" NOT NULL DEFAULT 'REPORTED',
    "reporter_type" "ticket_reporter_type" NOT NULL DEFAULT 'STAFF',
    "reported_by_user_id" UUID,
    "claimed_by_contact" TEXT,
    "claimed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "lost_property_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_contact" TEXT NOT NULL,
    "staff_user_id" UUID NOT NULL,
    "direction" "call_direction" NOT NULL,
    "summary" TEXT NOT NULL,
    "related_ticket_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "call_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_profiles_tenant_id_phone_key" ON "customer_profiles"("tenant_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "customer_profiles_tenant_id_email_key" ON "customer_profiles"("tenant_id", "email");

-- CreateIndex
CREATE INDEX "customer_profiles_tenant_id_idx" ON "customer_profiles"("tenant_id");

-- CreateIndex
CREATE INDEX "lost_property_reports_tenant_id_status_idx" ON "lost_property_reports"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "lost_property_reports_tenant_id_trip_id_idx" ON "lost_property_reports"("tenant_id", "trip_id");

-- CreateIndex
CREATE INDEX "call_logs_tenant_id_customer_contact_idx" ON "call_logs"("tenant_id", "customer_contact");

-- CreateIndex
CREATE INDEX "call_logs_tenant_id_related_ticket_id_idx" ON "call_logs"("tenant_id", "related_ticket_id");
