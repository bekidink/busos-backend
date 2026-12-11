import { IsDateString, IsInt, IsOptional, IsString, IsUUID, MinLength, ValidateIf } from 'class-validator';

/**
 * Body for the internal "a metered action happened" call. `amount` is
 * typically 1 (e.g. one booking created) but isn't restricted to positive
 * values, so a calling service can post a correction (e.g. a cancelled
 * booking decrementing `bookings_per_month` back down).
 */
export class IncrementUsageDto {
  @IsUUID()
  tenantId!: string;

  @IsString()
  @MinLength(1)
  metricKey!: string;

  @IsInt()
  amount!: number;

  /** Defaults to now. Determines which calendar-month period the increment lands in. */
  @IsOptional()
  @IsDateString()
  occurredAt?: string;
}

/** Set (ISO date string) or clear (null) a tenant's grace-period deadline. */
export class SetGracePeriodDto {
  @ValidateIf((o: SetGracePeriodDto) => o.gracePeriodEndsAt !== null)
  @IsDateString()
  gracePeriodEndsAt!: string | null;
}
