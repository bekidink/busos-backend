import { IsIn, IsISO8601, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export const GRANULARITIES = ['day', 'week', 'month'] as const;
export type GranularityValue = (typeof GRANULARITIES)[number];

export class OccupancyByRouteQueryDto {
  @IsISO8601()
  dateFrom!: string;

  @IsISO8601()
  dateTo!: string;
}

export class RevenueTrendQueryDto {
  @IsISO8601()
  dateFrom!: string;

  @IsISO8601()
  dateTo!: string;

  @IsIn(GRANULARITIES)
  granularity!: GranularityValue;

  @IsOptional()
  @IsString()
  branchId?: string;
}

export class CashierVarianceQueryDto {
  @IsISO8601()
  dateFrom!: string;

  @IsISO8601()
  dateTo!: string;

  @IsOptional()
  @IsString()
  branchId?: string;
}

export class RouteProfitabilityQueryDto {
  @IsISO8601()
  dateFrom!: string;

  @IsISO8601()
  dateTo!: string;
}

export class UnderperformingTripsQueryDto {
  @IsISO8601()
  dateFrom!: string;

  @IsISO8601()
  dateTo!: string;

  @IsNumber()
  @Min(0)
  @Max(1)
  @Type(() => Number)
  minOccupancyThreshold!: number;

  @IsNumber()
  @Min(0)
  @Max(1)
  @Type(() => Number)
  minCancellationRateThreshold!: number;
}
