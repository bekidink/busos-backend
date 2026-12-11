import { IsBoolean, IsIn, IsOptional, IsString, IsUrl, MinLength } from 'class-validator';

/** Generic OIDC only in this change (no SAML) - see the model doc comment on `SsoProvider`. */
const SUPPORTED_PROVIDER_TYPES = ['oidc'] as const;

export class CreateSsoProviderDto {
  @IsOptional()
  @IsIn(SUPPORTED_PROVIDER_TYPES)
  providerType?: (typeof SUPPORTED_PROVIDER_TYPES)[number];

  @IsString()
  @MinLength(2)
  displayName!: string;

  /** The IdP's issuer base URL, e.g. "https://acme.okta.com/oauth2/default" - `/authorize` and
   * `/token` are appended to this at login/callback time. */
  @IsUrl({ require_tld: false })
  issuerUrl!: string;

  @IsString()
  @MinLength(1)
  clientId!: string;

  @IsString()
  @MinLength(1)
  clientSecret!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** e.g. "acme.com". Omit/null to disable just-in-time account provisioning for this provider. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  autoProvisionDomain?: string | null;
}

/** Same shape as create, every field optional - also how activate/deactivate works (PATCH
 * `{ "isActive": false }`), per the task's "including activate/deactivate" requirement. */
export class UpdateSsoProviderDto {
  @IsOptional()
  @IsIn(SUPPORTED_PROVIDER_TYPES)
  providerType?: (typeof SUPPORTED_PROVIDER_TYPES)[number];

  @IsOptional()
  @IsString()
  @MinLength(2)
  displayName?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  issuerUrl?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  clientId?: string;

  /** Optional on update - omit to leave the stored secret unchanged (never echoed back, so the
   * client can't round-trip it anyway). */
  @IsOptional()
  @IsString()
  @MinLength(1)
  clientSecret?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  autoProvisionDomain?: string | null;
}
