-- AlterEnum
ALTER TYPE "verification_status" ADD VALUE 'IN_REVIEW';
ALTER TYPE "verification_status" ADD VALUE 'NEEDS_MORE_INFO';

-- AlterTable
ALTER TABLE "kyc_subjects" ADD COLUMN "reviewed_by_user_id" UUID;
ALTER TABLE "kyc_subjects" ADD COLUMN "reviewed_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "kyc_review_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "from_status" "verification_status" NOT NULL,
    "to_status" "verification_status" NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kyc_review_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "kyc_review_events_tenant_id_subject_id_idx" ON "kyc_review_events"("tenant_id", "subject_id");

-- AddForeignKey
ALTER TABLE "kyc_review_events" ADD CONSTRAINT "kyc_review_events_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "kyc_subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
