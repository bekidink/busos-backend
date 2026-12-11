-- Period-close readiness checklist: one row per item per accounting period. Additive and
-- backward-compatible - a pre-existing accounting period simply has zero
-- period_close_checklist_items rows and is never auto-backfilled by this migration (the lock
-- gate skips the checklist requirement entirely for such a period - see AccountingPeriodsService).

-- CreateEnum
CREATE TYPE "period_close_checklist_item_type" AS ENUM ('ALL_CASHIER_SESSIONS_CLOSED', 'ALL_JOURNALS_BALANCED', 'NO_UNRESOLVED_RECONCILIATION_VARIANCES', 'TRIAL_BALANCE_REVIEWED');

-- CreateEnum
CREATE TYPE "period_close_checklist_status" AS ENUM ('PENDING', 'PASSED', 'FAILED', 'ACKNOWLEDGED');

-- CreateTable
CREATE TABLE "period_close_checklist_items" (
    "id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "item" "period_close_checklist_item_type" NOT NULL,
    "status" "period_close_checklist_status" NOT NULL DEFAULT 'PENDING',
    "checked_at" TIMESTAMPTZ(3),
    "checked_by_user_id" UUID,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "period_close_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "period_close_checklist_items_period_id_item_key" ON "period_close_checklist_items"("period_id", "item");

-- AddForeignKey
ALTER TABLE "period_close_checklist_items" ADD CONSTRAINT "period_close_checklist_items_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "accounting_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
