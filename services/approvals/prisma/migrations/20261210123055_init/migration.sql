-- CreateEnum
CREATE TYPE "approval_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "approval_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "request_type" TEXT NOT NULL,
    "reference_id" UUID NOT NULL,
    "requested_by_user_id" UUID NOT NULL,
    "amount_cents" INTEGER,
    "reason" TEXT NOT NULL,
    "status" "approval_status" NOT NULL DEFAULT 'PENDING',
    "decided_by_user_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "approval_requests_tenant_id_status_idx" ON "approval_requests"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "approval_requests_tenant_id_request_type_idx" ON "approval_requests"("tenant_id", "request_type");

-- CreateIndex
CREATE INDEX "approval_requests_tenant_id_reference_id_idx" ON "approval_requests"("tenant_id", "reference_id");
