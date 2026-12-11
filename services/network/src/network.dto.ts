import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BaySlotStatus, DistrictStatus } from './generated/prisma/enums.js';

export class CreateStopDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsString()
  @MinLength(1)
  city!: string;

  @IsOptional()
  @IsNumber()
  latitude?: number;

  @IsOptional()
  @IsNumber()
  longitude?: number;
}

export class RouteStopInputDto {
  @IsString()
  stopId!: string;

  @IsInt()
  @Min(0)
  distanceFromOriginKm!: number;

  @IsInt()
  @Min(0)
  offsetMinutes!: number;
}

export class CreateRouteDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsString()
  @MinLength(1)
  code!: string;

  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => RouteStopInputDto)
  stops!: RouteStopInputDto[]; // ordered origin -> destination
}

export class UpdateStopDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  city?: string;

  @IsOptional()
  @IsNumber()
  latitude?: number;

  @IsOptional()
  @IsNumber()
  longitude?: number;

  /** Passenger-facing destination marketing copy. */
  @IsOptional()
  @IsString()
  description?: string;

  /** A file-storage upload id, validated before saving. */
  @IsOptional()
  @IsString()
  imageFileId?: string;

  /** Assign/reassign this stop to a district, or pass null to clear it. */
  @IsOptional()
  @IsString()
  districtId?: string | null;
}

export class UpdateRouteDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  // Full replacement of the ordered stop sequence, same shape as create. Safe to change even
  // after trips exist: scheduling snapshots a route's stops into its own TripStop rows at trip
  // creation time (see services/scheduling/prisma/schema.prisma's TripStop model), so it never
  // re-reads Route/RouteStop live - only trips created *after* this edit see the new sequence.
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => RouteStopInputDto)
  stops?: RouteStopInputDto[];
}

export class CreateDistrictDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateDistrictDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class ListDistrictsQueryDto {
  /** Filter by operational status (ACTIVE/SUSPENDED). */
  @IsOptional()
  @IsEnum(DistrictStatus)
  status?: DistrictStatus;

  /** Free-text search over name/description. */
  @IsOptional()
  @IsString()
  q?: string;
}

export class CancelDistrictDto {
  @IsString()
  @MinLength(1)
  reason!: string;
}

export class UpdateMarketplaceListingDto {
  /** Opt-in flag only - an operator must be able to run privately without publishing inventory to the marketplace. */
  @IsBoolean()
  isMarketplaceListed!: boolean;
}

// --- Terminal bays & slot assignments -----------------------------------

export class CreateTerminalBayDto {
  /** The Stop (acting as the terminal/station) this bay belongs to. */
  @IsString()
  @MinLength(1)
  stationId!: string;

  @IsString()
  @MinLength(1)
  label!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateTerminalBayDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  label?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateBaySlotAssignmentDto {
  /** Opaque reference to scheduling's Trip id - optional (a bay can be held ahead of a trip). */
  @IsOptional()
  @IsString()
  tripId?: string;

  @IsDateString()
  startAt!: string;

  @IsDateString()
  endAt!: string;
}

export class UpdateBaySlotAssignmentDto {
  @IsOptional()
  @IsEnum(BaySlotStatus)
  status?: BaySlotStatus;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;
}

export class ListBayAssignmentsQueryDto {
  /** Filter to assignments whose [startAt, endAt) window overlaps this calendar date (UTC day). */
  @IsOptional()
  @IsDateString()
  date?: string;
}
