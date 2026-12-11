import { IsIn, IsObject, IsOptional, IsString } from 'class-validator';

export const ACTIVITY_TIERS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type ActivityTierValue = (typeof ACTIVITY_TIERS)[number];

/** Internal-only: another service reports that an event of a given metric happened for a
 * subject. Always succeeds - see ActivityObservationService.record. */
export class RecordActivityDto {
  @IsString()
  tenantId!: string;

  @IsString()
  metricKey!: string;

  @IsString()
  subjectType!: string;

  @IsString()
  subjectId!: string;

  @IsOptional()
  @IsObject()
  context?: Record<string, unknown>;
}

export class ListActivityObservationsQueryDto {
  @IsOptional()
  @IsString()
  metricKey?: string;

  @IsOptional()
  @IsIn(ACTIVITY_TIERS)
  tier?: ActivityTierValue;

  @IsOptional()
  @IsString()
  subjectType?: string;
}
