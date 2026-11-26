import { IsEmail, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { MEMBERSHIP_ROLES, type MembershipRole } from '@busos/contracts';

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
