import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsOptional, IsPositive, IsString, Min, ValidateNested } from 'class-validator';

export class RequisitionLineDto {
  @IsString()
  description!: string;

  @IsInt()
  @IsPositive()
  quantity!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedUnitCostCents?: number;
}

export class CreateRequisitionDto {
  @IsString()
  description!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RequisitionLineDto)
  lines!: RequisitionLineDto[];
}
