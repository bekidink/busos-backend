-- AlterTable
ALTER TABLE "agents" ADD COLUMN     "branch_id" UUID;

-- AlterTable
ALTER TABLE "brokers" ADD COLUMN     "branch_id" UUID;
