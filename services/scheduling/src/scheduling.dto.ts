import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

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

export class CreateBrokerDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsInt()
  @Min(0)
  @Max(10_000)
  commissionBps!: number;
}
