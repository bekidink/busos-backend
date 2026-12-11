-- CreateEnum
CREATE TYPE "add_on_category" AS ENUM ('FOOD', 'BAGGAGE_ALLOWANCE', 'LOUNGE', 'OTHER');

-- CreateTable
CREATE TABLE "add_on_services" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" "add_on_category" NOT NULL DEFAULT 'OTHER',
    "price_cents" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "route_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "add_on_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "add_on_selections" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "add_on_service_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price_cents_at_selection" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "add_on_selections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "add_on_services_tenant_id_category_idx" ON "add_on_services"("tenant_id", "category");

-- CreateIndex
CREATE INDEX "add_on_services_tenant_id_route_id_idx" ON "add_on_services"("tenant_id", "route_id");

-- CreateIndex
CREATE INDEX "add_on_selections_tenant_id_booking_id_idx" ON "add_on_selections"("tenant_id", "booking_id");

-- CreateIndex
CREATE INDEX "add_on_selections_add_on_service_id_idx" ON "add_on_selections"("add_on_service_id");

-- AddForeignKey
ALTER TABLE "add_on_selections" ADD CONSTRAINT "add_on_selections_add_on_service_id_fkey" FOREIGN KEY ("add_on_service_id") REFERENCES "add_on_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
