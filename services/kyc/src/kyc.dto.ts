import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from '@busos/common';
import { IsIn, IsOptional, IsString } from 'class-validator';

const SUBJECT_TYPES = ['OPERATOR_STAFF', 'CREW', 'VEHICLE_OWNER'] as const;
const VERIFICATION_LEVELS = ['UNVERIFIED', 'BASIC', 'FULL'] as const;
// Statuses a tenant's own OWNER/ADMIN may set via the self-review endpoint below - unchanged
// from before, so existing tenant-side review behavior keeps working exactly as it did.
const VERIFICATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
// Full lifecycle, including the platform-review-only states (IN_REVIEW is set by /claim,
// never by a client-supplied status).
export const SUBMISSION_STATUSES = ['PENDING', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'NEEDS_MORE_INFO'] as const;
// Terminal/park decisions a platform admin can record via POST .../decision.
const PLATFORM_DECISIONS = ['APPROVED', 'REJECTED', 'NEEDS_MORE_INFO'] as const;

export class CreateSubjectDto {
  @IsIn(SUBJECT_TYPES)
  subjectType!: (typeof SUBJECT_TYPES)[number];

  @IsString()
  subjectRefId!: string;

  @IsString()
  displayName!: string;
}

export class AddEvidenceDto {
  @IsString()
  fileId!: string;

  @IsString()
  documentType!: string;
}

export class ReviewSubjectDto {
  @IsIn(VERIFICATION_LEVELS)
  verificationLevel!: (typeof VERIFICATION_LEVELS)[number];

  @IsIn(VERIFICATION_STATUSES)
  status!: (typeof VERIFICATION_STATUSES)[number];

  @IsOptional()
  @IsString()
  reviewNote?: string;
}

export class ListSubmissionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SUBMISSION_STATUSES })
  @IsOptional()
  @IsIn(SUBMISSION_STATUSES)
  status?: (typeof SUBMISSION_STATUSES)[number];

  /** Resolved to a tenantId via identity's tenant directory - see KycService.listForReview. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tenantSlug?: string;
}

export class DecisionDto {
  @IsIn(PLATFORM_DECISIONS)
  decision!: (typeof PLATFORM_DECISIONS)[number];

  @IsOptional()
  @IsString()
  notes?: string;
}
