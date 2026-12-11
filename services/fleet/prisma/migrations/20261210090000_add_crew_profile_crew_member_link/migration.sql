-- AlterTable: additive, nullable bridge from the newer CrewProfile workforce model back to the
-- legacy CrewMember record. No data backfill - existing CrewProfile rows get crew_member_id = NULL,
-- matching "no linked CrewProfile for an existing CrewMember yet" exactly (see
-- FleetService.getCrewMemberForScheduling / SchedulingService.assignCrew backward-compat path).
ALTER TABLE "crew_profiles" ADD COLUMN "crew_member_id" UUID;

-- CreateIndex: at most one CrewProfile per CrewMember. Postgres unique indexes allow unlimited
-- NULLs, so this does not block CrewProfile rows that aren't linked to any CrewMember.
CREATE UNIQUE INDEX "crew_profiles_crew_member_id_key" ON "crew_profiles"("crew_member_id");

-- AddForeignKey: ON DELETE SET NULL only clears the link on CrewProfile if the CrewMember row is
-- ever deleted - it never cascades into deleting the CrewProfile, and (since the FK only runs in
-- this direction) nothing here can delete a CrewMember.
ALTER TABLE "crew_profiles" ADD CONSTRAINT "crew_profiles_crew_member_id_fkey" FOREIGN KEY ("crew_member_id") REFERENCES "crew_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
