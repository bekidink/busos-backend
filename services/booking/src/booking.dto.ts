import { ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

const CHANNELS = ['COUNTER', 'ONLINE', 'AGENT'] as const;

export class HoldSeatsDto {
  @IsString()
  fromStopId!: string;

  @IsString()
  toStopId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  seatIds!: string[];

  @IsIn(CHANNELS)
  channel!: (typeof CHANNELS)[number];

  @IsOptional()
  @IsString()
  passengerName?: string;

  @IsOptional()
  @IsString()
  passengerPhone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  holdMinutes?: number;

  @IsOptional()
  @IsString()
  brokerId?: string;

  @IsOptional()
  @IsString()
  agentId?: string;
}

const PAYMENT_METHODS = ['CASH', 'TELEBIRR', 'CARD'] as const;

export class ConfirmBookingDto {
  @IsString()
  passengerName!: string;

  @IsOptional()
  @IsString()
  passengerPhone?: string;

  @IsIn(PAYMENT_METHODS)
  paymentMethod!: (typeof PAYMENT_METHODS)[number];

  @IsOptional()
  @IsString()
  paymentReference?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  amountCentsOverride?: number;
}

export class CancelBookingDto {
  @IsOptional()
  @IsString()
  reason?: string;
}
