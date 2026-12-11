import { IsIn, IsObject, IsOptional, IsString } from 'class-validator';

/** The fixed set of report types this v1 reporting layer implements - see reports.service.ts. */
export const REPORT_TYPES = [
  'occupancy_by_route',
  'revenue_trend',
  'cashier_variance',
  'route_profitability',
  'underperforming_trips',
] as const;
export type ReportTypeValue = (typeof REPORT_TYPES)[number];

export class CreateReportDefinitionDto {
  @IsString()
  name!: string;

  @IsIn(REPORT_TYPES)
  reportType!: ReportTypeValue;

  /** Saved query parameters for this reportType, e.g. `{ dateFrom, dateTo, granularity }` -
   * round-tripped as-is to the matching report endpoint by `POST .../run`. */
  @IsOptional()
  @IsObject()
  parameters?: Record<string, unknown>;
}
