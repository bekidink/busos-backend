-- AlterEnum: new issue-reporting ticket categories
ALTER TYPE "ticket_category" ADD VALUE IF NOT EXISTS 'BUG';
ALTER TYPE "ticket_category" ADD VALUE IF NOT EXISTS 'SERVICE_ISSUE';
ALTER TYPE "ticket_category" ADD VALUE IF NOT EXISTS 'COMPLAINT';

-- CreateEnum
CREATE TYPE "ticket_reporter_type" AS ENUM ('STAFF', 'CUSTOMER', 'OPERATOR');

-- CreateEnum
CREATE TYPE "no_show_reporter_type" AS ENUM ('OPERATOR', 'CUSTOMER');

-- AlterTable: distinguish who filed a ticket and (optionally) which booking/trip it's about
ALTER TABLE "support_tickets" ADD COLUMN "reporter_type" "ticket_reporter_type" NOT NULL DEFAULT 'STAFF';
ALTER TABLE "support_tickets" ADD COLUMN "booking_id" UUID;
ALTER TABLE "support_tickets" ADD COLUMN "trip_id" UUID;

-- CreateTable
CREATE TABLE "no_show_reports" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "booking_id" UUID,
    "reported_by" "no_show_reporter_type" NOT NULL,
    "reported_by_user_id" UUID,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "no_show_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "no_show_reports_tenant_id_trip_id_idx" ON "no_show_reports"("tenant_id", "trip_id");

-- CreateIndex
CREATE INDEX "no_show_reports_tenant_id_created_at_idx" ON "no_show_reports"("tenant_id", "created_at");
