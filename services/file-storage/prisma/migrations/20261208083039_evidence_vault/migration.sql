-- CreateEnum
CREATE TYPE "file_classification" AS ENUM ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "file_scan_status" AS ENUM ('PENDING', 'CLEAN', 'INFECTED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "file_access_action" AS ENUM ('VIEW', 'DOWNLOAD');

-- AlterTable
ALTER TABLE "file_objects"
  ADD COLUMN "classification" "file_classification" NOT NULL DEFAULT 'INTERNAL',
  ADD COLUMN "retention_expires_at" TIMESTAMPTZ(3),
  ADD COLUMN "legal_hold" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "scan_status" "file_scan_status" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "scan_completed_at" TIMESTAMPTZ(3);

-- Existing files predate the scan stub; mark them SKIPPED rather than
-- falsely implying a scan ran (PENDING would be misleading too - nothing is
-- ever going to pick them up for scanning).
UPDATE "file_objects" SET "scan_status" = 'SKIPPED', "scan_completed_at" = "created_at";

-- CreateIndex
CREATE INDEX "file_objects_tenant_id_retention_expires_at_idx" ON "file_objects"("tenant_id", "retention_expires_at");

-- CreateTable
CREATE TABLE "file_access_logs" (
    "id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "accessed_by_user_id" UUID,
    "action" "file_access_action" NOT NULL,
    "accessed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "file_access_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "file_access_logs_file_id_accessed_at_idx" ON "file_access_logs"("file_id", "accessed_at");

-- AddForeignKey
ALTER TABLE "file_access_logs" ADD CONSTRAINT "file_access_logs_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file_objects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
