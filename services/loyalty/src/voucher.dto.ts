import { IsIn, IsInt, IsISO8601, IsOptional, IsPositive, IsString, IsUUID, Min } from 'class-validator';

const DISCOUNT_TYPES = ['PERCENT', 'FIXED_AMOUNT'] as const;
const VOUCHER_STATUSES = ['ACTIVE', 'DISABLED', 'EXPIRED'] as const;

export class CreateVoucherDto {
  @IsString()
  code!: string;

  @IsIn(DISCOUNT_TYPES)
  discountType!: (typeof DISCOUNT_TYPES)[number];

  /** Percent (1-100) when discountType is PERCENT, cents when FIXED_AMOUNT. */
  @IsInt()
  @IsPositive()
  discountValue!: number;

  @IsOptional()
  @IsInt()
  @IsPositive()
  maxRedemptions?: number;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}

/** Every field optional so staff can disable a voucher, extend its expiry, or tweak its
 * limits independently - same patch-style shape as ParcelController's claim update. */
export class UpdateVoucherDto {
  @IsOptional()
  @IsIn(VOUCHER_STATUSES)
  status?: (typeof VOUCHER_STATUSES)[number];

  @IsOptional()
  @IsInt()
  @IsPositive()
  discountValue?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxRedemptions?: number;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}

export class RedeemVoucherDto {
  @IsString()
  code!: string;

  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @IsOptional()
  @IsString()
  customerIdentifier?: string;

  /** Optional order amount (in cents) to compute the discount against - a PERCENT voucher's
   * discount is only a concrete number once there's an amount to apply it to. Without it, the
   * raw discountType/discountValue is still returned so the caller can apply it itself. */
  @IsOptional()
  @IsInt()
  @IsPositive()
  amountCents?: number;
}
