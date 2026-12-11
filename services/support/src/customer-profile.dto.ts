import { IsBoolean, IsEmail, IsObject, IsOptional, IsString, ValidateIf } from 'class-validator';

export interface ContactPreferences {
  sms?: boolean;
  email?: boolean;
  call?: boolean;
}

/**
 * Create-or-upsert a customer profile by phone and/or email. At least one of
 * the two must be given (enforced in the service, same two-optional-fields
 * pattern as CreateGuestTicketDto's booking/trip requirement) since that's
 * the only way to find the row again later.
 */
export class UpsertCustomerProfileDto {
  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsObject()
  contactPreferences?: ContactPreferences;

  @IsOptional()
  @IsBoolean()
  marketingConsent?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;
}

/** Partial update - preferences/consent (and, staff-only, notes). */
export class UpdateCustomerProfileDto {
  @IsOptional()
  @IsObject()
  contactPreferences?: ContactPreferences;

  @IsOptional()
  @IsBoolean()
  marketingConsent?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;

  // Present only so a caller can explicitly re-send phone/email on the same
  // upsert-style PATCH without a separate endpoint; both stay optional.
  @ValidateIf((o) => o.phone !== undefined)
  @IsString()
  phone?: string;

  @ValidateIf((o) => o.email !== undefined)
  @IsEmail()
  email?: string;
}
