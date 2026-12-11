-- AlterTable
ALTER TABLE "tickets" ADD COLUMN "check_in_code" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "tickets_check_in_code_key" ON "tickets"("check_in_code");
