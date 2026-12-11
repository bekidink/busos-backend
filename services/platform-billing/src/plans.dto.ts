import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Min, MinLength } from 'class-validator';

const BILLING_INTERVALS = ['MONTHLY', 'ANNUAL'] as const;
const SUBSCRIPTION_STATUSES = ['ACTIVE', 'CANCELED', 'PAST_DUE'] as const;

export class CreatePlanDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(0)
  priceCents!: number;

  @IsIn(BILLING_INTERVALS)
  billingInterval!: (typeof BILLING_INTERVALS)[number];

  @IsOptional()
  @IsInt()
  @Min(0)
  maxBranches?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxVehicles?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxUsers?: number;
}

export class UpdatePlanDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  priceCents?: number;

  @IsOptional()
  @IsIn(BILLING_INTERVALS)
  billingInterval?: (typeof BILLING_INTERVALS)[number];

  @IsOptional()
  @IsInt()
  @Min(0)
  maxBranches?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxVehicles?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxUsers?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class AssignSubscriptionDto {
  @IsUUID()
  planId!: string;

  @IsOptional()
  @IsIn(SUBSCRIPTION_STATUSES)
  status?: (typeof SUBSCRIPTION_STATUSES)[number];

  @IsOptional()
  @Type(() => Date)
  renewsAt?: Date;
}
