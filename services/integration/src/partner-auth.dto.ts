import { IsString } from 'class-validator';

export class VerifyPartnerApiKeyDto {
  @IsString()
  apiKey!: string;
}
