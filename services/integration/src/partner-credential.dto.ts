import { ArrayNotEmpty, IsArray, IsString, Matches, MaxLength } from 'class-validator';

/** "resource:action" - e.g. "search:read", "booking:write". Not a closed catalog (partners'
 * needed scopes vary), just a consistent shape. */
const SCOPE_PATTERN = /^[a-z][a-z-]*:[a-z][a-z-]*$/;

export class CreatePartnerCredentialDto {
  @IsString()
  @MaxLength(200)
  partnerName!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @Matches(SCOPE_PATTERN, { each: true, message: 'each scope must look like "resource:action", e.g. "search:read"' })
  scopes!: string[];
}
