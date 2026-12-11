import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, Min, MinLength, ValidateNested } from 'class-validator';

export const SYNC_COMMAND_STATUSES = ['PENDING', 'ACCEPTED', 'DUPLICATE', 'OUT_OF_SEQUENCE'] as const;
export type SyncCommandStatusValue = (typeof SYNC_COMMAND_STATUSES)[number];

export class PushSyncCommandDto {
  @IsString()
  @MinLength(1)
  clientCommandId!: string;

  @IsInt()
  @Min(1)
  sequence!: number;

  @IsString()
  @MinLength(1)
  commandType!: string;

  @IsObject()
  payload!: Record<string, unknown>;
}

export class PushSyncBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PushSyncCommandDto)
  commands!: PushSyncCommandDto[];
}

export class ListSyncCommandsQueryDto {
  @IsOptional()
  @IsIn(SYNC_COMMAND_STATUSES)
  status?: SyncCommandStatusValue;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sinceSequence?: number;
}
