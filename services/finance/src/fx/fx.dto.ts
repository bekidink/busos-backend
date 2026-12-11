import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsNumber, IsOptional, IsPositive, IsString, Length, Min } from 'class-validator';

/** POST /finance/fx/rates - staff-entered only; no external FX-provider integration in this
 * release (`source` defaults to "manual"). 1 unit of baseCurrencyCode = `rate` units of
 * quoteCurrencyCode, effective at `effectiveAt`. */
export class CreateExchangeRateDto {
  @IsString()
  @Length(3, 3)
  baseCurrencyCode!: string;

  @IsString()
  @Length(3, 3)
  quoteCurrencyCode!: string;

  @IsNumber({ maxDecimalPlaces: 10 })
  @IsPositive()
  rate!: number;

  @IsDateString()
  effectiveAt!: string;

  @IsOptional()
  @IsString()
  source?: string;
}

/** GET /finance/fx/rates - optional filters; unfiltered returns every rate, newest first. */
export class ListExchangeRatesDto {
  @IsOptional()
  @IsString()
  @Length(3, 3)
  baseCurrencyCode?: string;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  quoteCurrencyCode?: string;
}

/** GET /finance/fx/convert - picks the most recent rate at or before `at` (defaults to now), 404s
 * when no (from, to) rate exists at or before that time. */
export class ConvertFxQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amountCents!: number;

  @IsString()
  @Length(3, 3)
  from!: string;

  @IsString()
  @Length(3, 3)
  to!: string;

  @IsOptional()
  @IsDateString()
  at?: string;
}
