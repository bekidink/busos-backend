-- CreateEnum
CREATE TYPE "crew_profile_role" AS ENUM ('DRIVER', 'CONDUCTOR');

-- CreateEnum
CREATE TYPE "crew_availability_type" AS ENUM ('LEAVE', 'UNAVAILABLE', 'SICK');

-- CreateEnum
CREATE TYPE "crew_availability_status" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "crew_profiles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "crew_profile_role" NOT NULL,
    "employee_number" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crew_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crew_qualifications" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "crew_profile_id" UUID NOT NULL,
    "qualification_type" TEXT NOT NULL,
    "reference_number" TEXT,
    "issued_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crew_qualifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crew_availabilities" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "crew_profile_id" UUID NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "type" "crew_availability_type" NOT NULL,
    "reason" TEXT,
    "status" "crew_availability_status" NOT NULL DEFAULT 'REQUESTED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crew_availabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crew_duty_assignments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "crew_profile_id" UUID NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "trip_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crew_duty_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crew_allowances" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "crew_profile_id" UUID NOT NULL,
    "trip_id" UUID,
    "amount_cents" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crew_allowances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crew_profiles_tenant_id_idx" ON "crew_profiles"("tenant_id");

-- CreateIndex
CREATE INDEX "crew_qualifications_crew_profile_id_expires_at_idx" ON "crew_qualifications"("crew_profile_id", "expires_at");

-- CreateIndex
CREATE INDEX "crew_availabilities_crew_profile_id_start_at_end_at_idx" ON "crew_availabilities"("crew_profile_id", "start_at", "end_at");

-- CreateIndex
CREATE INDEX "crew_duty_assignments_crew_profile_id_start_at_end_at_idx" ON "crew_duty_assignments"("crew_profile_id", "start_at", "end_at");

-- CreateIndex
CREATE INDEX "crew_allowances_crew_profile_id_idx" ON "crew_allowances"("crew_profile_id");

-- AddForeignKey
ALTER TABLE "crew_qualifications" ADD CONSTRAINT "crew_qualifications_crew_profile_id_fkey" FOREIGN KEY ("crew_profile_id") REFERENCES "crew_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crew_availabilities" ADD CONSTRAINT "crew_availabilities_crew_profile_id_fkey" FOREIGN KEY ("crew_profile_id") REFERENCES "crew_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crew_duty_assignments" ADD CONSTRAINT "crew_duty_assignments_crew_profile_id_fkey" FOREIGN KEY ("crew_profile_id") REFERENCES "crew_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crew_allowances" ADD CONSTRAINT "crew_allowances_crew_profile_id_fkey" FOREIGN KEY ("crew_profile_id") REFERENCES "crew_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
