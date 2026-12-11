import { IsArray, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateSeatMapDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(20)
  rows!: number;

  @IsInt()
  @Min(1)
  @Max(6)
  columns!: number;
}

const SEAT_TYPES = ['STANDARD', 'VIP'] as const;

export class UpdateSeatInputDto {
  @IsString()
  id!: string;

  @IsIn(SEAT_TYPES)
  type!: (typeof SEAT_TYPES)[number];
}

export class UpdateSeatMapDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  // Only individual seats' `type` can change after creation - rows/columns are fixed because
  // existing Vehicle/Seat/Trip references are keyed on the original seat count and grid shape.
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateSeatInputDto)
  seats?: UpdateSeatInputDto[];
}

export class CreateVehicleDto {
  @IsString()
  @MinLength(1)
  plateNumber!: string;

  @IsInt()
  @Min(1)
  capacity!: number;

  @IsString()
  seatMapId!: string;
}

const VEHICLE_STATUSES = ['ACTIVE', 'MAINTENANCE', 'RETIRED'] as const;

export class UpdateVehicleDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  plateNumber?: string;

  @IsOptional()
  @IsIn(VEHICLE_STATUSES)
  status?: (typeof VEHICLE_STATUSES)[number];
}

const CREW_ROLES = ['DRIVER', 'CONDUCTOR'] as const;

export class CreateCrewMemberDto {
  @IsString()
  @MinLength(2)
  fullName!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsIn(CREW_ROLES)
  role!: (typeof CREW_ROLES)[number];

  @IsOptional()
  @IsString()
  licenseNumber?: string;
}

export class UpdateCrewMemberDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  fullName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  licenseNumber?: string;
}

const CREW_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;

export class UpdateCrewStatusDto {
  @IsIn(CREW_STATUSES)
  status!: (typeof CREW_STATUSES)[number];
}

const DOCUMENT_TYPES = ['INSURANCE', 'ROADWORTHINESS', 'LIBRE', 'LICENSE'] as const;

export class CreateDocumentDto {
  @IsOptional()
  @IsString()
  vehicleId?: string;

  @IsOptional()
  @IsString()
  crewMemberId?: string;

  @IsIn(DOCUMENT_TYPES)
  type!: (typeof DOCUMENT_TYPES)[number];

  @IsString()
  documentNumber!: string;

  @IsOptional()
  @IsDateString()
  issuedAt?: string;

  @IsDateString()
  expiresAt!: string;

  @IsOptional()
  @IsString()
  fileId?: string;
}

export class UpdateDocumentDto {
  @IsOptional()
  @IsIn(DOCUMENT_TYPES)
  type?: (typeof DOCUMENT_TYPES)[number];

  @IsOptional()
  @IsString()
  documentNumber?: string;

  @IsOptional()
  @IsDateString()
  issuedAt?: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsString()
  fileId?: string;
}

export class AssignVehicleRouteDto {
  @IsString()
  @MinLength(1)
  routeId!: string;
}

// ---- Crew workforce scheduling (CrewProfile and friends - see schema.prisma for why this is
// a separate model family from CrewMember above) ----

const CREW_PROFILE_ROLES = ['DRIVER', 'CONDUCTOR'] as const;

export class CreateCrewProfileDto {
  /** Opaque reference to identity's User - not validated cross-service, same convention as
   * VehicleRouteAssignment.routeId. */
  @IsString()
  @MinLength(1)
  userId!: string;

  @IsIn(CREW_PROFILE_ROLES)
  role!: (typeof CREW_PROFILE_ROLES)[number];

  @IsOptional()
  @IsString()
  employeeNumber?: string;

  /**
   * Optional: link this new CrewProfile to an existing CrewMember (see schema.prisma's note on
   * CrewProfile.crewMemberId). Chosen over a separate `POST /crew-members/:id/crew-profile`
   * endpoint because profile creation already goes through this one DTO/method - adding one
   * optional field here is less surface area than a parallel creation path. Validated in
   * FleetService.createCrewProfile: must reference a real CrewMember in this tenant (404
   * otherwise) and must not already have a linked CrewProfile (409 otherwise - at most one
   * CrewProfile per CrewMember).
   */
  @IsOptional()
  @IsString()
  crewMemberId?: string;
}

export class UpdateCrewProfileDto {
  @IsOptional()
  @IsIn(CREW_PROFILE_ROLES)
  role?: (typeof CREW_PROFILE_ROLES)[number];

  @IsOptional()
  @IsString()
  employeeNumber?: string;
}

export class CreateCrewQualificationDto {
  @IsString()
  @MinLength(2)
  qualificationType!: string;

  @IsOptional()
  @IsString()
  referenceNumber?: string;

  @IsOptional()
  @IsDateString()
  issuedAt?: string;

  @IsDateString()
  expiresAt!: string;
}

export class UpdateCrewQualificationDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  qualificationType?: string;

  @IsOptional()
  @IsString()
  referenceNumber?: string;

  @IsOptional()
  @IsDateString()
  issuedAt?: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

const CREW_AVAILABILITY_TYPES = ['LEAVE', 'UNAVAILABLE', 'SICK'] as const;
const CREW_AVAILABILITY_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED'] as const;

export class CreateCrewAvailabilityDto {
  @IsDateString()
  startAt!: string;

  @IsDateString()
  endAt!: string;

  @IsIn(CREW_AVAILABILITY_TYPES)
  type!: (typeof CREW_AVAILABILITY_TYPES)[number];

  @IsOptional()
  @IsString()
  reason?: string;
}

/** Ordinary editing of the window/reason - approval workflow is the separate status endpoint below. */
export class UpdateCrewAvailabilityDto {
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class UpdateCrewAvailabilityStatusDto {
  @IsIn(CREW_AVAILABILITY_STATUSES)
  status!: (typeof CREW_AVAILABILITY_STATUSES)[number];
}

export class CreateCrewDutyAssignmentDto {
  @IsDateString()
  startAt!: string;

  @IsDateString()
  endAt!: string;

  @IsOptional()
  @IsString()
  tripId?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

/** Ordinary editing (e.g. fixing a wrong time range typo'd in) - NOT a re-run of the
 * scheduling-conflict gate. That gate only applies at creation time, via scheduling's
 * PATCH .../assign-crew flow calling the internal assignment-check endpoint; once a duty
 * assignment exists, correcting it is plain CRUD. */
export class UpdateCrewDutyAssignmentDto {
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsString()
  tripId?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateCrewAllowanceDto {
  @IsOptional()
  @IsString()
  tripId?: string;

  @IsInt()
  amountCents!: number;

  @IsString()
  @MinLength(1)
  type!: string;

  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdateCrewAllowanceDto {
  @IsOptional()
  @IsInt()
  amountCents?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  type?: string;

  @IsOptional()
  @IsString()
  note?: string;
}

// ---- Vehicle maintenance / workshop (VehicleDefect, WorkOrder, WorkOrderLabor - see
// schema.prisma for why these are a separate model family from CrewProfile/VehicleDocument) ----

const DEFECT_SEVERITIES = ['MINOR', 'MAJOR', 'CRITICAL'] as const;
const DEFECT_STATUSES = ['REPORTED', 'TRIAGED', 'IN_REPAIR', 'RESOLVED'] as const;

export class CreateVehicleDefectDto {
  @IsString()
  @MinLength(2)
  description!: string;

  @IsIn(DEFECT_SEVERITIES)
  severity!: (typeof DEFECT_SEVERITIES)[number];
}

export class UpdateVehicleDefectStatusDto {
  @IsIn(DEFECT_STATUSES)
  status!: (typeof DEFECT_STATUSES)[number];
}

const WORK_ORDER_STATUSES = [
  'REPORTED',
  'TRIAGED',
  'APPROVED',
  'PARTS_PENDING',
  'IN_PROGRESS',
  'QUALITY_CHECK',
  'RETURNED_TO_SERVICE',
  'CLOSED',
] as const;

export class CreateWorkOrderDto {
  @IsString()
  @MinLength(2)
  description!: string;

  @IsOptional()
  @IsString()
  defectId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedCostCents?: number;
}

export class UpdateWorkOrderDto {
  @IsOptional()
  @IsIn(WORK_ORDER_STATUSES)
  status?: (typeof WORK_ORDER_STATUSES)[number];

  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedCostCents?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  actualCostCents?: number;
}

export class CreateWorkOrderLaborDto {
  @IsOptional()
  @IsString()
  technicianUserId?: string;

  @IsNumber()
  @Min(0)
  hours!: number;

  @IsOptional()
  @IsString()
  note?: string;
}

// ---- Fuel & consumables tracking ----

export class CreateFuelTransactionDto {
  @IsOptional()
  @IsString()
  driverUserId?: string;

  @IsInt()
  @Min(0)
  odometerReading!: number;

  @IsNumber()
  @Min(0.01)
  quantityLiters!: number;

  @IsInt()
  @Min(0)
  unitPriceCents!: number;

  @IsOptional()
  @IsString()
  supplierName?: string;

  @IsOptional()
  @IsString()
  receiptReference?: string;

  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @IsOptional()
  @IsString()
  location?: string;
}
