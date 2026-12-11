-- CreateEnum
CREATE TYPE "insurance_claim_liability_review_status" AS ENUM ('PENDING', 'UNDER_REVIEW', 'LIABLE', 'NOT_LIABLE');

-- CreateEnum
CREATE TYPE "insurance_claim_compensation_status" AS ENUM ('NONE', 'OFFERED', 'PAID');

-- CreateTable
CREATE TABLE "insurance_claims" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "incident_id" UUID,
    "insurer_name" TEXT,
    "insurer_claim_reference" TEXT,
    "liability_review_status" "insurance_claim_liability_review_status" NOT NULL DEFAULT 'PENDING',
    "compensation_amount_cents" INTEGER,
    "compensation_status" "insurance_claim_compensation_status" NOT NULL DEFAULT 'NONE',
    "legal_hold" BOOLEAN NOT NULL DEFAULT false,
    "resolution" TEXT,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "insurance_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "insurance_claims_tenant_id_liability_review_status_idx" ON "insurance_claims"("tenant_id", "liability_review_status");

-- CreateIndex
CREATE INDEX "insurance_claims_tenant_id_compensation_status_idx" ON "insurance_claims"("tenant_id", "compensation_status");

-- CreateIndex
CREATE INDEX "insurance_claims_incident_id_idx" ON "insurance_claims"("incident_id");

-- AddForeignKey
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "emergency_incidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
