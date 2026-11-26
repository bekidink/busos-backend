import { IsDateString, IsIn, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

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
}
