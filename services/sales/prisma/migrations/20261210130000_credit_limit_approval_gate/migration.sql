-- CreateEnum
CREATE TYPE "credit_limit_approval_status" AS ENUM ('PENDING_APPROVAL');

-- AlterTable
ALTER TABLE "corporate_accounts"
  ADD COLUMN "pending_credit_limit_cents" INTEGER,
  ADD COLUMN "credit_limit_approval_status" "credit_limit_approval_status",
  ADD COLUMN "credit_limit_approval_request_id" UUID;
