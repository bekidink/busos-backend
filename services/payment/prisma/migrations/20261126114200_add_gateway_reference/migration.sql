-- AlterTable
ALTER TABLE "payments" ADD COLUMN "gateway_reference" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "payments_gateway_reference_key" ON "payments"("gateway_reference");
