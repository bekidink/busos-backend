-- AlterEnum
ALTER TYPE "purchase_order_status" ADD VALUE 'PENDING_APPROVAL';

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN "approval_request_id" UUID;
