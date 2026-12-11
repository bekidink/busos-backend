import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

const CALL_DIRECTIONS = ['INBOUND', 'OUTBOUND'] as const;
export type CallDirectionValue = (typeof CALL_DIRECTIONS)[number];

export { CALL_DIRECTIONS };

export class CreateCallLogDto {
  @IsString()
  customerContact!: string;

  @IsIn(CALL_DIRECTIONS)
  direction!: CallDirectionValue;

  @IsString()
  summary!: string;

  @IsOptional()
  @IsUUID()
  relatedTicketId?: string;
}
