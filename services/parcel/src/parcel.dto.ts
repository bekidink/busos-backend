import { IsIn, IsNumber, IsOptional, IsPositive, IsString, Min } from 'class-validator';

export class BookParcelDto {
  @IsString()
  tripId!: string;

  @IsString()
  senderName!: string;

  @IsString()
  senderPhone!: string;

  @IsString()
  receiverName!: string;

  @IsString()
  receiverPhone!: string;

  @IsString()
  fromStopId!: string;

  @IsString()
  toStopId!: string;

  @IsNumber()
  @IsPositive()
  weightKg!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  declaredValueCents?: number;
}

const STATUSES = ['BOOKED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'] as const;

export class UpdateParcelStatusDto {
  @IsIn(STATUSES)
  status!: (typeof STATUSES)[number];
}

const CUSTODY_EVENT_TYPES = ['PICKED_UP', 'HANDED_OFF', 'LOADED', 'UNLOADED', 'DELIVERED', 'RETURNED'] as const;

export class LogCustodyEventDto {
  @IsIn(CUSTODY_EVENT_TYPES)
  eventType!: (typeof CUSTODY_EVENT_TYPES)[number];

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

const RESTRICTED_ITEM_CHECK_RESULTS = ['NOT_CHECKED', 'PASSED', 'FLAGGED'] as const;

export class SetRestrictedItemCheckDto {
  @IsIn(RESTRICTED_ITEM_CHECK_RESULTS)
  result!: (typeof RESTRICTED_ITEM_CHECK_RESULTS)[number];

  @IsOptional()
  @IsString()
  note?: string;
}

const CLAIM_REASONS = ['LOST', 'DAMAGED', 'DELAYED'] as const;

export class CreateParcelClaimDto {
  @IsString()
  claimantContact!: string;

  @IsIn(CLAIM_REASONS)
  reason!: (typeof CLAIM_REASONS)[number];

  @IsString()
  description!: string;
}

const CLAIM_STATUSES = ['OPEN', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SETTLED'] as const;

/** Staff decision on an existing claim - every field optional so a reviewer can
 * patch just the status, or attach a settlement amount once/after approving. */
export class UpdateParcelClaimDto {
  @IsOptional()
  @IsIn(CLAIM_STATUSES)
  status?: (typeof CLAIM_STATUSES)[number];

  @IsOptional()
  @IsNumber()
  @Min(0)
  settlementAmountCents?: number;
}
