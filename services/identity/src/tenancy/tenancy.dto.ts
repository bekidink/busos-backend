import { ArrayUnique, IsArray, IsEmail, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { MEMBERSHIP_ROLES, type MembershipRole } from '@busos/contracts';
import { PERMISSIONS } from './role-permissions.js';

export class CreateBranchDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsString()
  @MinLength(1)
  code!: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  address?: string;
}

export class UpdateBranchDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  code?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  address?: string;

  /** Links this branch to one of the tenant's legal entities (additive, nullable). */
  @IsOptional()
  @IsString()
  legalEntityId?: string;
}

// ---- Organizational reference data: operator groups, legal entities, brands, departments ----
// Plain CRUD reference data, same DTO/controller/service shape as Branch above.

export class CreateOperatorGroupDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateOperatorGroupDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateLegalEntityDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  operatorGroupId?: string;

  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  taxId?: string;

  @IsOptional()
  @IsString()
  bankAccountRef?: string;
}

export class UpdateLegalEntityDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  operatorGroupId?: string;

  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  taxId?: string;

  @IsOptional()
  @IsString()
  bankAccountRef?: string;
}

export class CreateBrandDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  legalEntityId?: string;

  @IsOptional()
  @IsString()
  logoFileId?: string;
}

export class UpdateBrandDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  legalEntityId?: string;

  @IsOptional()
  @IsString()
  logoFileId?: string;
}

export class CreateDepartmentDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  branchId?: string;
}

export class UpdateDepartmentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  branchId?: string;
}

export class UpdateMembershipRoleDto {
  @IsIn(MEMBERSHIP_ROLES)
  role!: MembershipRole;
}

const TENANT_STATUSES = ['SANDBOX', 'ACTIVE', 'SUSPENDED'] as const;
export type TenantStatusValue = (typeof TENANT_STATUSES)[number];

export class UpdateTenantStatusDto {
  @IsIn(TENANT_STATUSES)
  status!: TenantStatusValue;
}

export class GrantPlatformManagerDto {
  @IsEmail()
  email!: string;
}

export class UpdateRolePermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsIn(PERMISSIONS, { each: true })
  permissions!: string[];
}

export class CreateMembershipDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  @MinLength(2)
  fullName!: string;

  /** Only used when no account exists yet for this email — the staff member resets it on first login. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  temporaryPassword?: string;

  @IsIn(MEMBERSHIP_ROLES)
  role!: MembershipRole;

  @IsOptional()
  @IsString()
  branchId?: string;
}
