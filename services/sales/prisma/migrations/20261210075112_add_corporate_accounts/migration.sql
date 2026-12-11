-- CreateEnum
CREATE TYPE "corporate_account_status" AS ENUM ('PENDING', 'ACTIVE', 'CREDIT_HOLD', 'SUSPENDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "corporate_invoice_status" AS ENUM ('DRAFT', 'ISSUED', 'PAID', 'OVERDUE');

-- CreateTable
CREATE TABLE "corporate_accounts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "company_name" TEXT NOT NULL,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "credit_limit_cents" INTEGER NOT NULL,
    "status" "corporate_account_status" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "corporate_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approved_travellers" (
    "id" UUID NOT NULL,
    "corporate_account_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "employee_reference" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approved_travellers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate_booking_charges" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "corporate_account_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "charged_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invoice_id" UUID,

    CONSTRAINT "corporate_booking_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate_invoices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "corporate_account_id" UUID NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "total_amount_cents" INTEGER NOT NULL,
    "status" "corporate_invoice_status" NOT NULL DEFAULT 'DRAFT',
    "issued_at" TIMESTAMPTZ(3),
    "due_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "corporate_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "corporate_accounts_tenant_id_status_idx" ON "corporate_accounts"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "approved_travellers_corporate_account_id_idx" ON "approved_travellers"("corporate_account_id");

-- CreateIndex
CREATE INDEX "corporate_booking_charges_tenant_id_corporate_account_id_idx" ON "corporate_booking_charges"("tenant_id", "corporate_account_id");

-- CreateIndex
CREATE INDEX "corporate_booking_charges_invoice_id_idx" ON "corporate_booking_charges"("invoice_id");

-- CreateIndex
CREATE INDEX "corporate_invoices_tenant_id_corporate_account_id_status_idx" ON "corporate_invoices"("tenant_id", "corporate_account_id", "status");

-- AddForeignKey
ALTER TABLE "approved_travellers" ADD CONSTRAINT "approved_travellers_corporate_account_id_fkey" FOREIGN KEY ("corporate_account_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_booking_charges" ADD CONSTRAINT "corporate_booking_charges_corporate_account_id_fkey" FOREIGN KEY ("corporate_account_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_booking_charges" ADD CONSTRAINT "corporate_booking_charges_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "corporate_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_invoices" ADD CONSTRAINT "corporate_invoices_corporate_account_id_fkey" FOREIGN KEY ("corporate_account_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
