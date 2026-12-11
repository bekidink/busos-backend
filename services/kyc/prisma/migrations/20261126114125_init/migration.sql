-- CreateEnum
CREATE TYPE "subject_type" AS ENUM ('OPERATOR_STAFF', 'CREW', 'VEHICLE_OWNER');

-- CreateEnum
CREATE TYPE "verification_level" AS ENUM ('UNVERIFIED', 'BASIC', 'FULL');

-- CreateEnum
CREATE TYPE "verification_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "kyc_subjects" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "subject_type" "subject_type" NOT NULL,
    "subject_ref_id" UUID NOT NULL,
    "display_name" TEXT NOT NULL,
    "verification_level" "verification_level" NOT NULL DEFAULT 'UNVERIFIED',
    "status" "verification_status" NOT NULL DEFAULT 'PENDING',
    "review_note" TEXT,
    "consent_given_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kyc_subjects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kyc_evidence" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "document_type" TEXT NOT NULL,
    "file_id" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kyc_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "kyc_subjects_tenant_id_subject_type_subject_ref_id_key" ON "kyc_subjects"("tenant_id", "subject_type", "subject_ref_id");

-- CreateIndex
CREATE INDEX "kyc_evidence_tenant_id_subject_id_idx" ON "kyc_evidence"("tenant_id", "subject_id");

-- AddForeignKey
ALTER TABLE "kyc_evidence" ADD CONSTRAINT "kyc_evidence_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "kyc_subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
