import { IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

export class CreateBrokerDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsInt()
  @Min(0)
  @Max(10_000)
  commissionBps!: number;

  @IsOptional()
  @IsString()
  branchId?: string;
}

export class UpdateBrokerDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  /** Basis points, e.g. 500 = 5%. Applies to commission entries recorded after the change. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  commissionBps?: number;

  @IsOptional()
  @IsString()
  branchId?: string;
}

const AGENT_TYPES = ['STAFF', 'INDEPENDENT'] as const;

export class CreateAgentDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsIn(AGENT_TYPES)
  type!: (typeof AGENT_TYPES)[number];

  @IsInt()
  @Min(0)
  @Max(10_000)
  commissionBps!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  salesLimit?: number;

  @IsOptional()
  @IsString()
  branchId?: string;
}

const COMMISSION_STATUSES = ['PENDING', 'PAID'] as const;

/**
 * Records a commission accrual for a broker-attributed sale. Provide
 * `saleAmountCents` to have `amountCents` computed from the broker's current
 * `commissionBps` automatically; provide `amountCents` directly to override
 * (e.g. a flat/manually-adjusted commission unrelated to the booking total).
 * At least one of the two must be given.
 */
export class CreateBrokerCommissionDto {
  @IsString()
  @MinLength(1)
  bookingId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  saleAmountCents?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  amountCents?: number;
}

export class ListBrokerCommissionsQueryDto {
  @IsOptional()
  @IsIn(COMMISSION_STATUSES)
  status?: (typeof COMMISSION_STATUSES)[number];

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;
}

// --- Corporate accounts (B2B on-account billing) -------------------------

const CORPORATE_ACCOUNT_STATUSES = ['PENDING', 'ACTIVE', 'CREDIT_HOLD', 'SUSPENDED', 'CLOSED'] as const;

export class CreateCorporateAccountDto {
  @IsString()
  @MinLength(1)
  companyName!: string;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;

  @IsInt()
  @Min(0)
  creditLimitCents!: number;
}

export class UpdateCorporateAccountDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  creditLimitCents?: number;

  @IsOptional()
  @IsIn(CORPORATE_ACCOUNT_STATUSES)
  status?: (typeof CORPORATE_ACCOUNT_STATUSES)[number];

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  companyName?: string;
}

export class CreateApprovedTravellerDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  employeeReference?: string;
}

export class CreateCorporateChargeDto {
  @IsString()
  @MinLength(1)
  bookingId!: string;

  @IsInt()
  @Min(0)
  amountCents!: number;
}

export class GenerateCorporateInvoiceDto {
  @IsDateString()
  periodStart!: string;

  @IsDateString()
  periodEnd!: string;
}

const CORPORATE_INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'PAID', 'OVERDUE'] as const;

export class UpdateCorporateInvoiceDto {
  @IsIn(CORPORATE_INVOICE_STATUSES)
  status!: (typeof CORPORATE_INVOICE_STATUSES)[number];

  @IsOptional()
  @IsDateString()
  dueAt?: string;
}
