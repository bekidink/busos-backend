-- CreateEnum
CREATE TYPE "sso_login_attempt_outcome" AS ENUM ('INITIATED', 'SUCCEEDED', 'FAILED_DOMAIN_MISMATCH', 'FAILED_PROVIDER_ERROR');

-- CreateTable
CREATE TABLE "sso_providers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "provider_type" TEXT NOT NULL DEFAULT 'oidc',
    "display_name" TEXT NOT NULL,
    "issuer_url" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "client_secret" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "auto_provision_domain" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sso_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sso_login_attempts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sso_provider_id" UUID NOT NULL,
    "email" TEXT,
    "outcome" "sso_login_attempt_outcome" NOT NULL DEFAULT 'INITIATED',
    "detail" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sso_login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sso_providers_tenant_id_idx" ON "sso_providers"("tenant_id");

-- CreateIndex
CREATE INDEX "sso_login_attempts_tenant_id_idx" ON "sso_login_attempts"("tenant_id");

-- CreateIndex
CREATE INDEX "sso_login_attempts_sso_provider_id_idx" ON "sso_login_attempts"("sso_provider_id");

-- AddForeignKey
ALTER TABLE "sso_providers" ADD CONSTRAINT "sso_providers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sso_login_attempts" ADD CONSTRAINT "sso_login_attempts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sso_login_attempts" ADD CONSTRAINT "sso_login_attempts_sso_provider_id_fkey" FOREIGN KEY ("sso_provider_id") REFERENCES "sso_providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
