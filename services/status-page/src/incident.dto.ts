import { IsArray, IsIn, IsISO8601, IsOptional, IsString } from 'class-validator';

export const INCIDENT_STATUSES = ['INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'RESOLVED'] as const;
export const INCIDENT_IMPACTS = ['NONE', 'MINOR', 'MAJOR', 'CRITICAL'] as const;

export type IncidentStatusValue = (typeof INCIDENT_STATUSES)[number];
export type IncidentImpactValue = (typeof INCIDENT_IMPACTS)[number];

/** Creating an incident also posts its first timeline entry (standard status-page pattern: an
 * incident is never reported without at least one update) - see IncidentService.create. */
export class CreateIncidentDto {
  @IsString()
  title!: string;

  @IsOptional()
  @IsIn(INCIDENT_STATUSES)
  status?: IncidentStatusValue;

  @IsIn(INCIDENT_IMPACTS)
  impact!: IncidentImpactValue;

  @IsArray()
  @IsString({ each: true })
  affectedComponentIds!: string[];

  @IsOptional()
  @IsISO8601()
  startedAt?: string;

  @IsOptional()
  @IsString()
  initialMessage?: string;
}

/** Posting a timeline update also advances the parent incident's status to the same value
 * (the snapshot stored on the update) - see IncidentService.postUpdate. */
export class PostIncidentUpdateDto {
  @IsIn(INCIDENT_STATUSES)
  status!: IncidentStatusValue;

  @IsString()
  message!: string;
}
