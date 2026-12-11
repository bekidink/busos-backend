import { IsArray, IsIn, IsISO8601, IsOptional, IsString } from 'class-validator';

export const MAINTENANCE_WINDOW_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;

export type MaintenanceWindowStatusValue = (typeof MAINTENANCE_WINDOW_STATUSES)[number];

export class CreateMaintenanceWindowDto {
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsISO8601()
  scheduledStart!: string;

  @IsISO8601()
  scheduledEnd!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  affectedComponentIds?: string[];
}

export class UpdateMaintenanceWindowDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsISO8601()
  scheduledStart?: string;

  @IsOptional()
  @IsISO8601()
  scheduledEnd?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  affectedComponentIds?: string[];

  @IsOptional()
  @IsIn(MAINTENANCE_WINDOW_STATUSES)
  status?: MaintenanceWindowStatusValue;
}
