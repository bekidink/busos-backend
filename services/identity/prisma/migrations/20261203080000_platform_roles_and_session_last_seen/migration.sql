-- CreateEnum
CREATE TYPE "platform_role" AS ENUM ('PLATFORM_SUPER_ADMIN', 'PLATFORM_SUPPORT', 'PLATFORM_FINANCE', 'PLATFORM_KYC_REVIEWER', 'PLATFORM_BILLING');

-- AlterTable
ALTER TABLE "users" ADD COLUMN "platform_role" "platform_role";

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN "last_seen_at" TIMESTAMPTZ(3);
