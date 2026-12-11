import { IsDateString, IsInt, Min } from 'class-validator';

export class CreateTenantInvoiceDto {
  @IsDateString()
  periodStart!: string;

  @IsDateString()
  periodEnd!: string;

  @IsInt()
  @Min(0)
  amountCents!: number;
}
