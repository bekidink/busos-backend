import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export const INSURANCE_CLAIM_LIABILITY_REVIEW_STATUSES = ['PENDING', 'UNDER_REVIEW', 'LIABLE', 'NOT_LIABLE'] as const;
export const INSURANCE_CLAIM_COMPENSATION_STATUSES = ['NONE', 'OFFERED', 'PAID'] as const;

export type InsuranceClaimLiabilityReviewStatusValue = (typeof INSURANCE_CLAIM_LIABILITY_REVIEW_STATUSES)[number];
export type InsuranceClaimCompensationStatusValue = (typeof INSURANCE_CLAIM_COMPENSATION_STATUSES)[number];

export class CreateInsuranceClaimDto {
  /** Optional - a claim may originate from an incident or be filed directly with the insurer. */
  @IsOptional()
  @IsUUID()
  incidentId?: string;

  @IsOptional()
  @IsString()
  insurerName?: string;

  @IsOptional()
  @IsString()
  insurerClaimReference?: string;
}

export class ListInsuranceClaimsQueryDto {
  @IsOptional()
  @IsIn(INSURANCE_CLAIM_LIABILITY_REVIEW_STATUSES)
  liabilityReviewStatus?: InsuranceClaimLiabilityReviewStatusValue;

  @IsOptional()
  @IsIn(INSURANCE_CLAIM_COMPENSATION_STATUSES)
  compensationStatus?: InsuranceClaimCompensationStatusValue;
}

/**
 * Update DTO for liability review / compensation / resolution. legalHold is deliberately not
 * settable here - it has its own endpoint/DTO (ToggleInsuranceClaimLegalHoldDto) since it's the
 * one field that overrides every other change on this same resource, not just another status.
 */
export class UpdateInsuranceClaimDto {
  @IsOptional()
  @IsString()
  insurerName?: string;

  @IsOptional()
  @IsString()
  insurerClaimReference?: string;

  @IsOptional()
  @IsIn(INSURANCE_CLAIM_LIABILITY_REVIEW_STATUSES)
  liabilityReviewStatus?: InsuranceClaimLiabilityReviewStatusValue;

  @IsOptional()
  @IsInt()
  @Min(0)
  compensationAmountCents?: number;

  @IsOptional()
  @IsIn(INSURANCE_CLAIM_COMPENSATION_STATUSES)
  compensationStatus?: InsuranceClaimCompensationStatusValue;

  @IsOptional()
  @IsString()
  resolution?: string;

  @IsOptional()
  @IsISO8601()
  resolvedAt?: string;
}

export class ToggleInsuranceClaimLegalHoldDto {
  @IsBoolean()
  legalHold!: boolean;
}
