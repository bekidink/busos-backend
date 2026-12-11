import { IsOptional, IsString, IsUUID } from 'class-validator';

const REPORTED_BY = ['OPERATOR', 'CUSTOMER'] as const;
export type NoShowReportedByValue = (typeof REPORTED_BY)[number];

export class CreateNoShowReportDto {
  @IsUUID()
  tripId!: string;

  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export { REPORTED_BY };
