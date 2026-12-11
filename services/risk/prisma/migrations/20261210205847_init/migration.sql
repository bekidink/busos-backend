-- CreateEnum
CREATE TYPE "activity_tier" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "review_note_status" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED_ACTION_TAKEN', 'RESOLVED_NO_ACTION', 'CLOSED');

-- CreateTable
CREATE TABLE "activity_rules" (
    "id" UUID NOT NULL,
    "tenant_id" UUID,
    "metric_key" TEXT NOT NULL,
    "threshold" INTEGER NOT NULL,
    "window_minutes" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_observations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "rule_id" UUID,
    "metric_key" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "tier" "activity_tier" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_notes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "status" "review_note_status" NOT NULL DEFAULT 'OPEN',
    "assigned_to_user_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "review_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_note_observations" (
    "review_note_id" UUID NOT NULL,
    "observation_id" UUID NOT NULL,

    CONSTRAINT "review_note_observations_pkey" PRIMARY KEY ("review_note_id","observation_id")
);

-- CreateIndex
CREATE INDEX "activity_rules_tenant_id_metric_key_is_active_idx" ON "activity_rules"("tenant_id", "metric_key", "is_active");

-- CreateIndex
CREATE INDEX "activity_observations_tenant_id_metric_key_subject_type_sub_idx" ON "activity_observations"("tenant_id", "metric_key", "subject_type", "subject_id", "occurred_at");

-- CreateIndex
CREATE INDEX "activity_observations_tenant_id_tier_idx" ON "activity_observations"("tenant_id", "tier");

-- CreateIndex
CREATE INDEX "review_notes_tenant_id_status_idx" ON "review_notes"("tenant_id", "status");

-- AddForeignKey
ALTER TABLE "activity_observations" ADD CONSTRAINT "activity_observations_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "activity_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_note_observations" ADD CONSTRAINT "review_note_observations_review_note_id_fkey" FOREIGN KEY ("review_note_id") REFERENCES "review_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_note_observations" ADD CONSTRAINT "review_note_observations_observation_id_fkey" FOREIGN KEY ("observation_id") REFERENCES "activity_observations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
