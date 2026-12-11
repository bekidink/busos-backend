import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min, MinLength } from 'class-validator';

export const IMPORT_TYPES = ['stops', 'fares', 'routes'] as const;
export type ImportType = (typeof IMPORT_TYPES)[number];

export const EXPORT_TYPES = IMPORT_TYPES;
export type ExportType = (typeof EXPORT_TYPES)[number];

export class PreviewImportDto {
  @IsUUID()
  tenantId!: string;

  @IsIn(IMPORT_TYPES)
  importType!: ImportType;

  /** Raw CSV text (not a multipart upload - see data-ops.controller.ts header comment). */
  @IsString()
  @MinLength(1)
  csvContent!: string;

  /** For ImportJob.rawFileName - purely descriptive, defaults below if omitted. */
  @IsOptional()
  @IsString()
  fileName?: string;
}

export class ImportRowsQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit = 50;
}

export class ExportQueryDto {
  @IsUUID()
  tenantId!: string;

  @IsIn(EXPORT_TYPES)
  exportType!: ExportType;
}
