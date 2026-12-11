import { IsOptional, IsString, IsUUID } from 'class-validator';

const LOST_PROPERTY_STATUSES = ['REPORTED', 'CLAIMED', 'DISPOSED'] as const;
export type LostPropertyStatusValue = (typeof LOST_PROPERTY_STATUSES)[number];

export { LOST_PROPERTY_STATUSES };

export class CreateLostPropertyReportDto {
  @IsOptional()
  @IsUUID()
  tripId?: string;

  @IsString()
  description!: string;

  @IsOptional()
  @IsString()
  foundLocation?: string;
}

export class ClaimLostPropertyDto {
  @IsString()
  claimedByContact!: string;
}
