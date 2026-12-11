-- CreateEnum
CREATE TYPE "fare_modifier_kind" AS ENUM ('DATE_RANGE', 'DAYS_OF_WEEK');

-- CreateTable
CREATE TABLE "fare_modifiers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "route_id" UUID,
    "name" TEXT NOT NULL,
    "kind" "fare_modifier_kind" NOT NULL,
    "days_of_week" INTEGER[],
    "valid_from" TIMESTAMPTZ(3),
    "valid_to" TIMESTAMPTZ(3),
    "multiplier_bps" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fare_modifiers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fare_modifiers_tenant_id_route_id_idx" ON "fare_modifiers"("tenant_id", "route_id");
