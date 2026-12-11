-- CreateEnum
CREATE TYPE "sync_command_status" AS ENUM ('PENDING', 'ACCEPTED', 'DUPLICATE', 'OUT_OF_SEQUENCE');

-- DropIndex
DROP INDEX "sso_login_attempts_sso_provider_id_idx";

-- DropIndex
DROP INDEX "sso_login_attempts_tenant_id_idx";

-- DropIndex
DROP INDEX "sso_providers_tenant_id_idx";

-- AlterTable
ALTER TABLE "devices" ADD COLUMN     "last_sync_sequence" INTEGER;

-- CreateTable
CREATE TABLE "sync_commands" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "client_command_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "command_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "sync_command_status" NOT NULL DEFAULT 'PENDING',
    "result_detail" JSONB,
    "server_acknowledged_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_commands_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sync_commands_device_id_sequence_idx" ON "sync_commands"("device_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "sync_commands_device_id_client_command_id_key" ON "sync_commands"("device_id", "client_command_id");

-- AddForeignKey
ALTER TABLE "sync_commands" ADD CONSTRAINT "sync_commands_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
