import { PaginationQueryDto } from '@busos/common';
import { IsIn, IsISO8601, IsInt, IsOptional, IsString, Min } from 'class-validator';

const METHODS = ['CASH', 'TELEBIRR', 'CARD'] as const;
const STATUSES = ['PENDING', 'CAPTURED', 'FAILED', 'REFUNDED'] as const;

export class CreatePaymentDto {
  @IsString()
  tenantId!: string;

  @IsString()
  bookingId!: string;

  @IsString()
  tripId!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsInt()
  @Min(0)
  amountCents!: number;

  @IsIn(METHODS)
  method!: (typeof METHODS)[number];

  @IsOptional()
  @IsString()
  reference?: string;
}

export class RefundPaymentDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

/** Filters for the platform-admin cross-tenant transactions view. Dates bound `createdAt`
 * (not `capturedAt`, which is null for anything that hasn't captured yet) so PENDING/FAILED
 * rows are still reachable by date range. */
export class ListPlatformTransactionsDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  tenantSlug?: string;

  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];

  @IsOptional()
  @IsIn(METHODS)
  method?: (typeof METHODS)[number];

  @IsOptional()
  @IsISO8601()
  dateFrom?: string;

  @IsOptional()
  @IsISO8601()
  dateTo?: string;
}
