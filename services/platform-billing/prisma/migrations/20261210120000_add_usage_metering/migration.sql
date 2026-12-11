-- AlterTable
ALTER TABLE "tenant_subscriptions" ADD COLUMN "grace_period_ends_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "plan_entitlements" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "metric_key" TEXT NOT NULL,
    "limit_value" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_counters" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "metric_key" TEXT NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "current_value" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "usage_counters_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plan_entitlements_plan_id_metric_key_key" ON "plan_entitlements"("plan_id", "metric_key");

-- CreateIndex
CREATE UNIQUE INDEX "usage_counters_tenant_id_metric_key_period_start_key" ON "usage_counters"("tenant_id", "metric_key", "period_start");

-- CreateIndex
CREATE INDEX "usage_counters_tenant_id_period_start_idx" ON "usage_counters"("tenant_id", "period_start");

-- AddForeignKey
ALTER TABLE "plan_entitlements" ADD CONSTRAINT "plan_entitlements_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
