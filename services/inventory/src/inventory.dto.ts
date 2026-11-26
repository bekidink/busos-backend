import { ArrayMinSize, IsArray, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class HoldSeatsDto {
  @IsString()
  fromStopId!: string;

  @IsString()
  toStopId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  seatIds!: string[];

  @IsString()
  bookingId!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  holdMinutes?: number;
}

export class ConfirmSeatBookingsDto {
  @IsString()
  bookingId!: string;
}

export class ReleaseSeatBookingsDto {
  @IsString()
  bookingId!: string;
}
