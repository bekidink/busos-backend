-- AlterEnum
ALTER TYPE "refund_status" ADD VALUE 'PENDING_APPROVAL';
ALTER TYPE "refund_status" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN "approval_request_id" UUID;
