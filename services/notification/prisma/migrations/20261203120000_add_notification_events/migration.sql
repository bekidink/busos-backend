-- CreateEnum
CREATE TYPE "notification_event_type" AS ENUM ('TRIP_DEPARTURE_REMINDER', 'TRIP_DELAYED', 'TRIP_CANCELLED', 'BOOKING_CONFIRMED', 'REFUND_ISSUED', 'SUPPORT_TICKET_UPDATED', 'EMERGENCY_ALERT');

-- CreateTable
CREATE TABLE "notification_event_type_configs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "event_type" "notification_event_type" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notification_event_type_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "event_type" "notification_event_type" NOT NULL,
    "payload" JSONB NOT NULL,
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "delivered_at" TIMESTAMPTZ(3),

    CONSTRAINT "notification_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notification_event_type_configs_tenant_id_event_type_key" ON "notification_event_type_configs"("tenant_id", "event_type");

-- CreateIndex
CREATE INDEX "notification_events_tenant_id_event_type_created_at_idx" ON "notification_events"("tenant_id", "event_type", "created_at");
