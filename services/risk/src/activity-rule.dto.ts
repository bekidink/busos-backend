import { IsBoolean, IsInt, IsOptional, IsString, Min } from 'class-validator';

export class CreateActivityRuleDto {
  @IsString()
  metricKey!: string;

  @IsInt()
  @Min(1)
  threshold!: number;

  @IsInt()
  @Min(1)
  windowMinutes!: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateActivityRuleDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  threshold?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  windowMinutes?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
