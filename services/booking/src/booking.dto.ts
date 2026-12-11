import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const CHANNELS = ['COUNTER', 'ONLINE', 'AGENT'] as const;

/** Who bears the cost of a refund - kept in sync with the `refund_bearer` Prisma enum. */
export const REFUND_BEARERS = ['CUSTOMER', 'PLATFORM', 'TENANT'] as const;
export type RefundBearerValue = (typeof REFUND_BEARERS)[number];

export class HoldSeatsDto {
  @IsString()
  fromStopId!: string;

  @IsString()
  toStopId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  seatIds!: string[];

  @IsIn(CHANNELS)
  channel!: (typeof CHANNELS)[number];

  @IsOptional()
  @IsString()
  passengerName?: string;

  @IsOptional()
  @IsString()
  passengerPhone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  holdMinutes?: number;

  @IsOptional()
  @IsString()
  brokerId?: string;

  @IsOptional()
  @IsString()
  agentId?: string;

  @IsOptional()
  @IsString()
  promoCode?: string;
}

const PAYMENT_METHODS = ['CASH', 'TELEBIRR', 'CARD'] as const;

export class ConfirmBookingDto {
  @IsString()
  passengerName!: string;

  @IsOptional()
  @IsString()
  passengerPhone?: string;

  @IsIn(PAYMENT_METHODS)
  paymentMethod!: (typeof PAYMENT_METHODS)[number];

  @IsOptional()
  @IsString()
  paymentReference?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  amountCentsOverride?: number;
}

export class CancelBookingDto {
  @IsOptional()
  @IsString()
  reason?: string;

  /** Override the default bearer attribution for this cancellation's policy-driven refund
   * (see BookingService.cancelBooking - defaults to TENANT when omitted). */
  @IsOptional()
  @IsIn(REFUND_BEARERS)
  bearer?: RefundBearerValue;
}

export class CheckInDto {
  @IsString()
  code!: string;
}

export class CancellationPolicyTierDto {
  @IsInt()
  @Min(0)
  hoursBeforeDeparture!: number;

  @IsInt()
  @Min(0)
  @Max(10_000)
  refundPercentBps!: number;
}

export class SetCancellationPolicyDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CancellationPolicyTierDto)
  tiers!: CancellationPolicyTierDto[];
}

export class ManualRefundDto {
  @IsNumber()
  @Min(1)
  amountCents!: number;

  @IsOptional()
  @IsString()
  reason?: string;

  /** Who bears this goodwill refund's cost. Defaults to PLATFORM when omitted (see
   * BookingService.manualRefund) since this is a fully manual override outside the tenant's
   * configured cancellation policy. */
  @IsOptional()
  @IsIn(REFUND_BEARERS)
  bearer?: RefundBearerValue;
}

export class ListRefundsQueryDto {
  @IsOptional()
  @IsIn(['COMPLETED', 'PENDING_MANUAL'])
  status?: 'COMPLETED' | 'PENDING_MANUAL';

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;
}

/** Kept in sync with the `review_status` Prisma enum. */
export const REVIEW_STATUSES = ['PUBLISHED', 'HIDDEN'] as const;
export type ReviewStatusValue = (typeof REVIEW_STATUSES)[number];

export class SubmitReviewDto {
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @IsString()
  comment?: string;
}

export class ListReviewsQueryDto {
  @IsOptional()
  @IsString()
  tripId?: string;

  @IsOptional()
  @IsIn(REVIEW_STATUSES)
  status?: ReviewStatusValue;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  minRating?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  maxRating?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  page = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  limit = 20;
}

export class ReviewSummaryQueryDto {
  @IsString()
  tripId!: string;
}

export class ModerateReviewDto {
  @IsIn(REVIEW_STATUSES)
  status!: ReviewStatusValue;
}
