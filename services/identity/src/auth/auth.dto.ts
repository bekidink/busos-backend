import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

/**
 * Tenant onboarding is now platform-admin-gated (tenants no longer self-register) - see
 * `AuthService.provisionTenant`. No password field: a random temporary password is
 * generated server-side and returned once in the response for the admin to hand off.
 */
export class ProvisionTenantDto {
  @IsString()
  @MinLength(2)
  tenantName!: string;

  @IsString()
  @MinLength(2)
  tenantSlug!: string;

  /** The new tenant owner's full name. */
  @IsString()
  @MinLength(2)
  fullName!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

export class LoginDto {
  @IsString()
  identifier!: string; // email or phone

  @IsString()
  @MinLength(1)
  password!: string;

  @IsOptional()
  @IsString()
  tenantSlug?: string; // disambiguate when the user has memberships in multiple tenants
}

export class RefreshDto {
  @IsString()
  refreshToken!: string;
}

export class GuestSessionDto {
  @IsString()
  @MinLength(2)
  tenantSlug!: string;
}

export class ServiceTokenDto {
  @IsString()
  clientId!: string;

  @IsString()
  clientSecret!: string;
}
