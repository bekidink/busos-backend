import { IsInt, Min } from 'class-validator';

export class UpsertCommissionConfigDto {
  /** Basis points, e.g. 250 = 2.50%. */
  @IsInt()
  @Min(0)
  ratePercentBps!: number;

  @IsInt()
  @Min(0)
  flatFeeCents?: number;
}
