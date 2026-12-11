import { PaginationQueryDto } from '@busos/common';
import { MEMBERSHIP_ROLES, PLATFORM_ROLES, type MembershipRole, type PlatformRole } from '@busos/contracts';
import { IsIn, IsOptional, IsString } from 'class-validator';

const MEMBERSHIP_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export type MembershipStatusValue = (typeof MEMBERSHIP_STATUSES)[number];

/** `GET /platform-admin/users` - cross-tenant user search/listing. */
export class ListPlatformUsersQueryDto extends PaginationQueryDto {
  /** Only users with a membership in this tenant. */
  @IsOptional()
  @IsString()
  tenantSlug?: string;

  /** Only users holding this membership role in some tenant (use with `tenantSlug` to scope it to one). */
  @IsOptional()
  @IsIn(MEMBERSHIP_ROLES)
  role?: MembershipRole;

  /** Only users with a membership in this status (use with `tenantSlug` to scope it to one). */
  @IsOptional()
  @IsIn(MEMBERSHIP_STATUSES)
  status?: MembershipStatusValue;

  /** Free-text match against full name or email. */
  @IsOptional()
  @IsString()
  q?: string;
}

export class AssignPlatformRoleDto {
  @IsIn(PLATFORM_ROLES)
  platformRole!: PlatformRole;
}
