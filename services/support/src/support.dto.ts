import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

const CATEGORIES = ['GENERAL', 'BOOKING', 'PAYMENT', 'VEHICLE', 'BUG', 'SERVICE_ISSUE', 'COMPLAINT', 'OTHER'] as const;
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
const REPORTER_TYPES = ['STAFF', 'CUSTOMER', 'OPERATOR'] as const;

export type TicketCategoryValue = (typeof CATEGORIES)[number];
export type TicketPriorityValue = (typeof PRIORITIES)[number];
export type TicketStatusValue = (typeof STATUSES)[number];
export type TicketReporterTypeValue = (typeof REPORTER_TYPES)[number];

export class CreateTicketDto {
  @IsString()
  subject!: string;

  @IsString()
  description!: string;

  @IsOptional()
  @IsIn(CATEGORIES)
  category?: TicketCategoryValue;

  @IsOptional()
  @IsIn(PRIORITIES)
  priority?: TicketPriorityValue;

  /** Who this ticket is filed for; defaults to STAFF (the caller filing for themself). */
  @IsOptional()
  @IsIn(REPORTER_TYPES)
  reporterType?: TicketReporterTypeValue;

  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @IsOptional()
  @IsUUID()
  tripId?: string;
}

/**
 * Guest (passenger self-service) ticket creation - mirrors booking's
 * `@AllowGuest()` pattern. reporterType is always forced to CUSTOMER
 * server-side; it's not accepted from the client. At least one of
 * bookingId/tripId must be supplied for context (enforced in the service,
 * since class-validator doesn't check across two optional fields cleanly here).
 */
export class CreateGuestTicketDto {
  @IsString()
  subject!: string;

  @IsString()
  description!: string;

  @IsOptional()
  @IsIn(CATEGORIES)
  category?: TicketCategoryValue;

  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @IsOptional()
  @IsUUID()
  tripId?: string;
}

export class AddMessageDto {
  @IsString()
  body!: string;
}

export class UpdateTicketStatusDto {
  @IsIn(STATUSES)
  status!: TicketStatusValue;
}

export class AssignTicketDto {
  @IsString()
  assignedToUserId!: string;
}

/** SLA window per priority, used to compute SupportTicket.dueAt at creation time. */
export const SLA_HOURS_BY_PRIORITY: Record<TicketPriorityValue, number> = {
  HIGH: 4,
  MEDIUM: 24,
  LOW: 72,
};

/** Ticket statuses that no longer count toward SLA breach once reached. */
export const TERMINAL_TICKET_STATUSES: readonly TicketStatusValue[] = ['RESOLVED', 'CLOSED'];
