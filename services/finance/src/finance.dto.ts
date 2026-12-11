import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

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

export class ListFinanceBookingsDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  routeId?: string;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  /** Contains-search against passengerName. */
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class FinanceReconciliationQueryDto {
  @IsDateString()
  dateFrom!: string;

  @IsDateString()
  dateTo!: string;

  @IsOptional()
  @IsString()
  branchId?: string;
}

export class ListFinanceRefundsDto {
  @IsOptional()
  @IsIn(['COMPLETED', 'PENDING_MANUAL'])
  status?: 'COMPLETED' | 'PENDING_MANUAL';

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @IsOptional()
  @IsString()
  branchId?: string;
}
