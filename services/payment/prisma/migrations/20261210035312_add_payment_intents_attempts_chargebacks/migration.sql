-- CreateEnum
CREATE TYPE "payment_intent_status" AS ENUM ('CREATED', 'REQUIRES_ACTION', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "payment_attempt_status" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'TIMED_OUT');

-- CreateEnum
CREATE TYPE "chargeback_status" AS ENUM ('OPENED', 'EVIDENCE_SUBMITTED', 'WON', 'LOST');

-- CreateTable
CREATE TABLE "payment_intents" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "booking_id" UUID,
    "amount_cents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "payment_intent_status" NOT NULL DEFAULT 'CREATED',
    "idempotency_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_intents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL,
    "payment_intent_id" UUID NOT NULL,
    "provider" "payment_method" NOT NULL,
    "provider_reference" TEXT,
    "status" "payment_attempt_status" NOT NULL DEFAULT 'PENDING',
    "raw_response_snapshot" JSONB,
    "attempted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ(3),

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chargebacks" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "payment_intent_id" UUID,
    "legacy_payment_id" UUID,
    "reason" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "status" "chargeback_status" NOT NULL DEFAULT 'OPENED',
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "chargebacks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_intents_tenant_id_status_idx" ON "payment_intents"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_intents_tenant_id_idempotency_key_key" ON "payment_intents"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "payment_attempts_payment_intent_id_idx" ON "payment_attempts"("payment_intent_id");

-- CreateIndex
CREATE INDEX "payment_attempts_provider_reference_idx" ON "payment_attempts"("provider_reference");

-- CreateIndex
CREATE INDEX "chargebacks_tenant_id_idx" ON "chargebacks"("tenant_id");

-- CreateIndex
CREATE INDEX "chargebacks_payment_intent_id_idx" ON "chargebacks"("payment_intent_id");

-- CreateIndex
CREATE INDEX "chargebacks_legacy_payment_id_idx" ON "chargebacks"("legacy_payment_id");

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_payment_intent_id_fkey" FOREIGN KEY ("payment_intent_id") REFERENCES "payment_intents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chargebacks" ADD CONSTRAINT "chargebacks_payment_intent_id_fkey" FOREIGN KEY ("payment_intent_id") REFERENCES "payment_intents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
