import { IsInt, IsOptional, IsPositive, IsString, IsUUID } from 'class-validator';

export class CreateLoyaltyAccountDto {
  @IsString()
  customerIdentifier!: string;
}

export class EarnPointsDto {
  @IsInt()
  @IsPositive()
  points!: number;

  @IsOptional()
  @IsUUID()
  bookingId?: string;

  /** Days until these points lapse if unredeemed. Defaults to 365 when not given. */
  @IsOptional()
  @IsInt()
  @IsPositive()
  expiresInDays?: number;

  @IsOptional()
  @IsString()
  note?: string;
}

export class RedeemPointsDto {
  @IsInt()
  @IsPositive()
  points!: number;

  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
