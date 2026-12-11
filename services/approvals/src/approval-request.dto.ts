import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type ApprovalStatusValue = (typeof APPROVAL_STATUSES)[number];

/** Internal-only: another service opens a request against its own domain object (e.g. a refund).
 * Carries tenantId explicitly in the body, same convention as e.g. payment's CreatePaymentDto -
 * there's no `req.user` on a service-to-service call for `@CurrentTenantId()` to read. */
export class CreateApprovalRequestDto {
  @IsString()
  tenantId!: string;

  /** e.g. "booking_refund". Free-form - new call sites don't need a schema change here. */
  @IsString()
  requestType!: string;

  /** The UUID of the thing being approved, in the requesting service's own id space. */
  @IsUUID()
  referenceId!: string;

  @IsUUID()
  requestedByUserId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  amountCents?: number;

  @IsString()
  reason!: string;
}

export class ListApprovalRequestsQueryDto {
  @IsOptional()
  @IsIn(APPROVAL_STATUSES)
  status?: ApprovalStatusValue;

  @IsOptional()
  @IsString()
  requestType?: string;
}

export class DecideApprovalRequestDto {
  @IsBoolean()
  approve!: boolean;

  @IsOptional()
  @IsString()
  decisionNote?: string;
}
