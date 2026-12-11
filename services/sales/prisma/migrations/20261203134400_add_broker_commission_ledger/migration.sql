-- CreateEnum
CREATE TYPE "commission_status" AS ENUM ('PENDING', 'PAID');

-- CreateTable
CREATE TABLE "broker_commission_ledger_entries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "sale_amount_cents" INTEGER,
    "amount_cents" INTEGER NOT NULL,
    "status" "commission_status" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paid_at" TIMESTAMPTZ(3),

    CONSTRAINT "broker_commission_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "broker_commission_ledger_entries_tenant_id_broker_id_status_idx" ON "broker_commission_ledger_entries"("tenant_id", "broker_id", "status");

-- CreateIndex
CREATE INDEX "broker_commission_ledger_entries_booking_id_idx" ON "broker_commission_ledger_entries"("booking_id");

-- AddForeignKey
ALTER TABLE "broker_commission_ledger_entries" ADD CONSTRAINT "broker_commission_ledger_entries_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "brokers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
