import { IsIn, IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';

export class CheckInBaggageDto {
  @IsString()
  bookingId!: string;

  @IsString()
  tripId!: string;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  weightKg?: number;
}

const STATUSES = ['CHECKED_IN', 'LOADED', 'UNLOADED', 'CLAIMED', 'LOST'] as const;

export class UpdateBaggageStatusDto {
  @IsIn(STATUSES)
  status!: (typeof STATUSES)[number];
}
