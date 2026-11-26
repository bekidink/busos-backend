import { Body, Controller, Post, UnauthorizedException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '@busos/common';

import { serviceClientSecrets, env } from '../config.js';
import { AuthService } from '../auth/auth.service.js';
import { ServiceTokenDto } from '../auth/auth.dto.js';

/**
 * How another service gets a service token: never reachable through the
 * gateway (any path segment literally named "internal" is blocked there), so
 * peers call this directly against identity's own URL.
 */
@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('token')
  async issueToken(@Body() dto: ServiceTokenDto) {
    const expected = serviceClientSecrets[dto.clientId];
    if (!expected || expected !== dto.clientSecret) {
      throw new UnauthorizedException('Unknown service client or secret.');
    }
    const accessToken = await this.authService.issueServiceToken(dto.clientId);
    return { accessToken, expiresIn: env.SERVICE_TOKEN_TTL_SECONDS };
  }
}
