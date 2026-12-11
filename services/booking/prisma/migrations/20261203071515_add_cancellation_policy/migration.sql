-- CreateTable
CREATE TABLE "cancellation_policies" (
    "tenant_id" UUID NOT NULL,
    "tiers" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cancellation_policies_pkey" PRIMARY KEY ("tenant_id")
);
