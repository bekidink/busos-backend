import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateFareRuleDto {
  @IsString()
  routeId!: string;

  @IsInt()
  @Min(0)
  baseFareCents!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  perKmCents?: number;
}

export class CreatePromoCodeDto {
  @IsString()
  code!: string;

  /** Opaque reference to a Route - when set, this promo only applies to bookings on that route. */
  @IsOptional()
  @IsString()
  routeId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  discountBps?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  discountCents?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxRedemptions?: number;

  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @IsOptional()
  @IsDateString()
  validTo?: string;
}

export class QuoteDto {
  @IsString()
  routeId!: string;

  @IsString()
  fromStopId!: string;

  @IsString()
  toStopId!: string;

  @IsInt()
  @Min(1)
  seatCount!: number;

  @IsInt()
  @Min(0)
  fallbackFareCentsPerSeat!: number;

  @IsOptional()
  @IsString()
  promoCode?: string;

  /**
   * The trip's actual departure date, so seasonal/day-of-week fare modifiers can be evaluated
   * against it. Optional and defaults to "now" when omitted - today's existing caller
   * (Booking's internal quote call) doesn't pass this yet, so until that's wired through,
   * modifiers only apply correctly to bookings made on the same day the trip departs. Any new
   * caller (the public preview endpoint, an admin pricing-preview tool) should always pass it.
   */
  @IsOptional()
  @IsDateString()
  travelDate?: string;
}

const FARE_MODIFIER_KINDS = ['DATE_RANGE', 'DAYS_OF_WEEK'] as const;

export class CreateFareModifierDto {
  @IsOptional()
  @IsString()
  routeId?: string;

  @IsString()
  name!: string;

  @IsIn(FARE_MODIFIER_KINDS)
  kind!: (typeof FARE_MODIFIER_KINDS)[number];

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOfWeek?: number[];

  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @IsOptional()
  @IsDateString()
  validTo?: string;

  @IsInt()
  @Min(1)
  multiplierBps!: number;
}

export class UpdateFareModifierDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOfWeek?: number[];

  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @IsOptional()
  @IsDateString()
  validTo?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  multiplierBps?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
