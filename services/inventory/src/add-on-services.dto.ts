import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';

export const ADD_ON_CATEGORIES = ['FOOD', 'BAGGAGE_ALLOWANCE', 'LOUNGE', 'OTHER'] as const;
export type AddOnCategory = (typeof ADD_ON_CATEGORIES)[number];

export class CreateAddOnServiceDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsIn(ADD_ON_CATEGORIES)
  category!: AddOnCategory;

  @IsInt()
  @Min(0)
  priceCents!: number;

  /** Opaque reference to a Route - when set, this add-on only applies to bookings on that route. */
  @IsOptional()
  @IsString()
  routeId?: string;
}

export class UpdateAddOnServiceDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(ADD_ON_CATEGORIES)
  category?: AddOnCategory;

  @IsOptional()
  @IsInt()
  @Min(0)
  priceCents?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateAddOnSelectionDto {
  /** Opaque reference to the Booking service's own Booking.id. */
  @IsString()
  bookingId!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;
}
