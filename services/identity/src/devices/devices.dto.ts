import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export class EnrollDeviceDto {
  /** Client-generated unique id (e.g. a UUID) the app itself generates and persists locally. */
  @IsString()
  @MinLength(1)
  deviceIdentifier!: string;

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  platform?: string;

  @IsOptional()
  @IsString()
  appVersion?: string;
}

export class ListDevicesQueryDto {
  @IsOptional()
  @IsIn(['ACTIVE', 'REVOKED'])
  status?: 'ACTIVE' | 'REVOKED';
}
