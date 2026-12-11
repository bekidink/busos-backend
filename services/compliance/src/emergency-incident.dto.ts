import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

export const EMERGENCY_INCIDENT_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const EMERGENCY_INCIDENT_CATEGORIES = ['ACCIDENT', 'MEDICAL', 'MECHANICAL_FAILURE', 'SECURITY', 'OTHER'] as const;
export const EMERGENCY_INCIDENT_STATUSES = ['REPORTED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED'] as const;

export type EmergencyIncidentSeverityValue = (typeof EMERGENCY_INCIDENT_SEVERITIES)[number];
export type EmergencyIncidentCategoryValue = (typeof EMERGENCY_INCIDENT_CATEGORIES)[number];
export type EmergencyIncidentStatusValue = (typeof EMERGENCY_INCIDENT_STATUSES)[number];

/**
 * One create DTO shared by both the staff and guest (passenger) paths - see
 * EmergencyIncidentController.create. reporterType/reportedByUserId are never
 * taken from the body; they're derived from the caller's token, the same
 * trust boundary as support's no-show reports and guest tickets.
 */
export class CreateEmergencyIncidentDto {
  @IsOptional()
  @IsUUID()
  tripId?: string;

  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsIn(EMERGENCY_INCIDENT_SEVERITIES)
  severity!: EmergencyIncidentSeverityValue;

  @IsOptional()
  @IsIn(EMERGENCY_INCIDENT_CATEGORIES)
  category?: EmergencyIncidentCategoryValue;

  @IsString()
  description!: string;

  /** Free-text location - a landmark/address, or a mobile client's formatted "lat,lng". */
  @IsOptional()
  @IsString()
  location?: string;
}

export class ResolveEmergencyIncidentDto {
  @IsString()
  resolutionNotes!: string;
}
