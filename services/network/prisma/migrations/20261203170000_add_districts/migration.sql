-- CreateEnum
CREATE TYPE "DistrictStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateTable
CREATE TABLE "districts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "status" "DistrictStatus" NOT NULL DEFAULT 'ACTIVE',
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "reactivated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "districts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "districts_tenant_id_idx" ON "districts"("tenant_id");

-- AlterTable
ALTER TABLE "stops" ADD COLUMN     "district_id" UUID;

-- CreateIndex
CREATE INDEX "stops_district_id_idx" ON "stops"("district_id");

-- AddForeignKey
ALTER TABLE "stops" ADD CONSTRAINT "stops_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
