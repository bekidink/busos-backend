import { IsIn, IsInt, IsISO8601, IsObject, IsOptional, IsString, Min } from 'class-validator';

// Intentionally reuses the legacy Payment.method's exact value set (see payment.dto.ts's
// METHODS) rather than inventing a parallel "provider" enum - a PaymentAttempt's provider is
// the same gateway surface the legacy Payment model already captures.
const PROVIDERS = ['CASH', 'TELEBIRR', 'CARD'] as const;
const ATTEMPT_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED', 'TIMED_OUT'] as const;
const CHARGEBACK_STATUSES = ['OPENED', 'EVIDENCE_SUBMITTED', 'WON', 'LOST'] as const;

export class CreatePaymentIntentDto {
  @IsOptional()
  @IsString()
  bookingId?: string;

  @IsInt()
  @Min(0)
  amountCents!: number;

  @IsString()
  currency!: string;

  /** Unique per tenant - a retried create with the same key returns the original intent. */
  @IsString()
  idempotencyKey!: string;
}

export class RecordPaymentAttemptDto {
  @IsIn(PROVIDERS)
  provider!: (typeof PROVIDERS)[number];

  @IsOptional()
  @IsString()
  providerReference?: string;

  @IsOptional()
  @IsIn(ATTEMPT_STATUSES)
  status?: (typeof ATTEMPT_STATUSES)[number];

  /** Whatever the provider returned, stored as-is (minus obvious card-number-shaped strings - see payment-intent.service.ts). */
  @IsOptional()
  @IsObject()
  rawResponseSnapshot?: Record<string, unknown>;
}

export class CreateChargebackDto {
  @IsOptional()
  @IsString()
  paymentIntentId?: string;

  @IsOptional()
  @IsString()
  legacyPaymentId?: string;

  @IsString()
  reason!: string;

  @IsInt()
  @Min(0)
  amountCents!: number;
}

export class UpdateChargebackDto {
  @IsIn(CHARGEBACK_STATUSES)
  status!: (typeof CHARGEBACK_STATUSES)[number];

  @IsOptional()
  @IsISO8601()
  resolvedAt?: string;
}
