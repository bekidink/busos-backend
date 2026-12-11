import { IsBoolean, IsISO8601, IsOptional } from 'class-validator';

export class SetLegalHoldDto {
  @IsBoolean()
  legalHold!: boolean;
}

export class SetRetentionDto {
  /** ISO-8601 timestamp, or omit/null to clear retention. */
  @IsOptional()
  @IsISO8601()
  retentionExpiresAt?: string | null;
}
