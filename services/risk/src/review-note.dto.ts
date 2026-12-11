import { ArrayMinSize, IsArray, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

export const REVIEW_NOTE_STATUSES = ['OPEN', 'UNDER_REVIEW', 'RESOLVED_ACTION_TAKEN', 'RESOLVED_NO_ACTION', 'CLOSED'] as const;
export type ReviewNoteStatusValue = (typeof REVIEW_NOTE_STATUSES)[number];

export class CreateReviewNoteDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('all', { each: true })
  observationIds!: string[];

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateReviewNoteDto {
  @IsOptional()
  @IsIn(REVIEW_NOTE_STATUSES)
  status?: ReviewNoteStatusValue;

  @IsOptional()
  @IsUUID()
  assignedToUserId?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
