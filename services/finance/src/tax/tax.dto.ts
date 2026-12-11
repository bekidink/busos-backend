import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsInt, IsNumber, IsOptional, IsPositive, IsString, Length, Min, MinLength } from 'class-validator';

export class CreateTaxJurisdictionDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @Length(2, 2)
  countryCode!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateTaxJurisdictionDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  @Length(2, 2)
  countryCode?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateTaxRateDto {
  @IsString()
  jurisdictionId!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  ratePercent!: number;

  @IsOptional()
  @IsString()
  appliesToAccountCode?: string;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;
}

export class UpdateTaxRateDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  ratePercent?: number;

  @IsOptional()
  @IsString()
  appliesToAccountCode?: string;

  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;
}

export class ListTaxRatesDto {
  @IsOptional()
  @IsString()
  jurisdictionId?: string;
}

/** GET /finance/tax/compute (@Internal-gated) - amountCents is treated as GROSS (tax-inclusive),
 * the standard VAT-inclusive-pricing convention for consumer-facing fares/tickets: the displayed
 * ticket price already includes VAT, and this endpoint backs that out into net/tax rather than
 * adding tax on top of a net price. */
export class ComputeTaxQueryDto {
  @IsString()
  tenantId!: string;

  @IsOptional()
  @IsString()
  accountCode?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  amountCents!: number;

  @IsOptional()
  @IsDateString()
  at?: string;
}

