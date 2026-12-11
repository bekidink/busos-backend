import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { SERVICES, type ServiceName } from '@busos/contracts';

const SERVICE_KEYS = [...SERVICES];

export class CreateServiceComponentDto {
  /** Human-friendly label shown on the public page, e.g. "Booking", "Payments" - not the raw
   * internal service slug. */
  @IsString()
  name!: string;

  /** Must match a `ServiceName` from @busos/contracts - the same key apps/gateway's own
   * `/health/ready` upstream map uses for this service. */
  @IsIn(SERVICE_KEYS)
  internalServiceKey!: ServiceName;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  isPubliclyListed?: boolean;
}

export class UpdateServiceComponentDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  isPubliclyListed?: boolean;
}
