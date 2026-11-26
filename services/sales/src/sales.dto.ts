import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateBrokerDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsInt()
  @Min(0)
  @Max(10_000)
  commissionBps!: number;
}

const AGENT_TYPES = ['STAFF', 'INDEPENDENT'] as const;

export class CreateAgentDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsIn(AGENT_TYPES)
  type!: (typeof AGENT_TYPES)[number];

  @IsInt()
  @Min(0)
  @Max(10_000)
  commissionBps!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  salesLimit?: number;
}
