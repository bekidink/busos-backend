import { IsDateString, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class OpenCashierSessionDto {
  @IsString()
  branchId!: string;

  @IsInt()
  @Min(0)
  openingFloatCents!: number;
}

export class CloseCashierSessionDto {
  @IsInt()
  @Min(0)
  closingCashCents!: number;
}

export class CreateSettlementDto {
  @IsString()
  tripId!: string;

  @IsString()
  vehicleId!: string;

  @IsInt()
  @Min(0)
  @Max(10_000)
  vehicleOwnerShareBps!: number;
}

export class CreatePayoutDto {
  @IsString()
  vehicleId!: string;

  @IsDateString()
  periodStart!: string;

  @IsDateString()
  periodEnd!: string;
}

export class MarkPayoutPaidDto {
  @IsOptional()
  @IsString()
  reference?: string;
}

export class CreateTenantInvoiceDto {
  @IsDateString()
  periodStart!: string;

  @IsDateString()
  periodEnd!: string;

  @IsInt()
  @Min(0)
  amountCents!: number;
}
