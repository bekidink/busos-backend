import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsString, Matches, Max, Min, MinLength } from 'class-validator';

export class CreateScheduleDto {
  @IsString()
  routeId!: string;

  @IsString()
  vehicleId!: string;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'departureTime must be HH:mm' })
  departureTime!: string;

  @IsArray()
  @ArrayMinSize(1)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOfWeek!: number[];

  @IsInt()
  @Min(0)
  basePriceCents!: number;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;
}

export class GenerateTripsDto {
  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;
}

const TRIP_TYPES = ['PASSENGER', 'CARGO'] as const;

export class CreateTripDto {
  @IsString()
  routeId!: string;

  @IsString()
  vehicleId!: string;

  @IsDateString()
  departureAt!: string;

  @IsInt()
  @Min(0)
  basePriceCents!: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  scheduleId?: string;

  /** Defaults to PASSENGER (normal seat-inventory flow). CARGO is a light freight variant -
   * no seat template/hold-seats flow applies to it. */
  @IsOptional()
  @IsIn(TRIP_TYPES)
  tripType?: (typeof TRIP_TYPES)[number];

  @IsOptional()
  @IsInt()
  @Min(0)
  cargoCapacityKg?: number;
}

const TRIP_UPDATE_STATUSES = ['BOARDING', 'DEPARTED', 'COMPLETED', 'CANCELLED'] as const;

export class UpdateTripStatusDto {
  @IsIn(TRIP_UPDATE_STATUSES)
  status!: (typeof TRIP_UPDATE_STATUSES)[number];
}

export class AssignCrewDto {
  @IsOptional()
  @IsString()
  driverId?: string;

  @IsOptional()
  @IsString()
  conductorId?: string;
}

export class RescheduleTripDto {
  @IsOptional()
  @IsDateString()
  departureAt?: string;

  @IsOptional()
  @IsString()
  vehicleId?: string;

  @IsOptional()
  @IsString()
  routeId?: string;
}

/** POST /trips/:id/delay - provide exactly one of delayMinutes or newDepartureTime, plus a reason. */
export class DelayTripDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  delayMinutes?: number;

  @IsOptional()
  @IsDateString()
  newDepartureTime?: string;

  @IsString()
  @MinLength(2)
  reason!: string;
}

export const DISPATCH_CHECKLIST_ITEMS = [
  'VEHICLE_ASSIGNED',
  'CREW_ASSIGNED',
  'VEHICLE_INSPECTION_CLEARED',
  'MANIFEST_READY',
  'NO_UNRESOLVED_EXCEPTIONS',
] as const;
export type DispatchChecklistItemValue = (typeof DISPATCH_CHECKLIST_ITEMS)[number];

const DISPATCH_CHECKLIST_STATUSES = ['PENDING', 'PASSED', 'FAILED', 'NOT_APPLICABLE'] as const;

/** PATCH /trips/:tripId/readiness/:item - an ordinary data-correction action; always requires
 * a note explaining the basis for the determination, same as any other audit-logged status
 * change in this codebase. */
export class UpdateReadinessItemDto {
  @IsIn(DISPATCH_CHECKLIST_STATUSES)
  status!: (typeof DISPATCH_CHECKLIST_STATUSES)[number];

  @IsString()
  @MinLength(2)
  note!: string;
}
