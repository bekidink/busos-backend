import { IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';

const METHODS = ['CASH', 'TELEBIRR', 'CARD'] as const;

export class CreatePaymentDto {
  @IsString()
  tenantId!: string;

  @IsString()
  bookingId!: string;

  @IsString()
  tripId!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsInt()
  @Min(0)
  amountCents!: number;

  @IsIn(METHODS)
  method!: (typeof METHODS)[number];

  @IsOptional()
  @IsString()
  reference?: string;
}

export class RefundPaymentDto {
  @IsOptional()
  @IsString()
  reason?: string;
}
