import { Controller, Get, Headers, Param, Query, Res } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { badRequest, Public } from '@busos/common';
import type { Response } from 'express';

import { SsoAuthService } from './sso-auth.service.js';

/**
 * The enterprise-SSO (OIDC federation) login/callback routes - parallel to, and wholly additive
 * alongside, the existing password (`AuthController.login`) and Google-social
 * (`AuthController.googleAuth`/`googleCallback`) login paths. Neither of those is touched here.
 *
 * Both routes are `@Public()`: they're hit by a browser mid-redirect before any BusOS session
 * exists, so there's nothing to authenticate against yet.
 */
@ApiTags('auth-sso')
@Controller('auth/sso')
export class SsoAuthController {
  constructor(private readonly ssoAuth: SsoAuthService) {}

  /**
   * Starts the authorization-code flow for one tenant's configured OIDC provider: looks up the
   * active `SsoProvider`, records an `SsoLoginAttempt` (`INITIATED`), and 302s the browser to the
   * IdP's `/authorize` endpoint.
   */
  @Public()
  @ApiExcludeEndpoint()
  @Get(':tenantSlug/:providerId/login')
  async login(
    @Param('tenantSlug') tenantSlug: string,
    @Param('providerId') providerId: string,
    @Res() res: Response,
  ) {
    const authorizeUrl = await this.ssoAuth.beginLogin(tenantSlug, providerId);
    res.redirect(302, authorizeUrl);
  }

  /**
   * The IdP's redirect target. Exchanges `code` for tokens, validates `state`, and either logs in
   * an existing tenant member or just-in-time-provisions a new one - see `SsoAuthService.
   * handleCallback` for the full flow and its documented trust/verification caveats.
   */
  @Public()
  @ApiExcludeEndpoint()
  @Get('callback')
  callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Headers('user-agent') userAgent?: string,
  ) {
    if (!code || !state) {
      throw badRequest('sso_callback_missing_params', 'The identity provider redirect is missing "code" or "state".');
    }
    return this.ssoAuth.handleCallback(code, state, userAgent);
  }
}
