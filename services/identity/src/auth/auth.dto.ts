import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class RegisterTenantDto {
  @IsString()
  @MinLength(2)
  tenantName!: string;

  @IsString()
  @MinLength(2)
  tenantSlug!: string;

  @IsString()
  @MinLength(2)
  fullName!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  @MinLength(8)
  password!: string;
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

export class ServiceTokenDto {
  @IsString()
  clientId!: string;

  @IsString()
  clientSecret!: string;
}
