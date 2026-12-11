-- Trip lifecycle: add DELAYED status, actual departure/arrival timestamps, delay reason.
ALTER TYPE "trip_status" ADD VALUE 'DELAYED';

ALTER TABLE "trips" ADD COLUMN "actual_departure_time" TIMESTAMPTZ(3);
ALTER TABLE "trips" ADD COLUMN "actual_arrival_time" TIMESTAMPTZ(3);
ALTER TABLE "trips" ADD COLUMN "delay_reason" TEXT;

-- Trip type: light PASSENGER/CARGO variant (no seat-inventory flow required for CARGO).
CREATE TYPE "trip_type" AS ENUM ('PASSENGER', 'CARGO');

ALTER TABLE "trips" ADD COLUMN "trip_type" "trip_type" NOT NULL DEFAULT 'PASSENGER';
ALTER TABLE "trips" ADD COLUMN "cargo_capacity_kg" INTEGER;
