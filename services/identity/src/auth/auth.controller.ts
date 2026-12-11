import { Body, Controller, Get, Headers, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard as PassportAuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { CurrentUser, forbidden, Public, type AuthUser } from '@busos/common';
import type { Request } from 'express';

import { AuthService } from './auth.service.js';
import { GuestSessionDto, LoginDto, ProvisionTenantDto, RefreshDto } from './auth.dto.js';
import type { GoogleProfile } from './google.strategy.js';

/** Same tenant-less super-admin check used by every other platform-admin route in this
 * repo (see PlatformController, payment's PlatformController, kyc's PlatformKycController). */
function assertPlatformAdmin(user: AuthUser) {
  if (!user.isSuperAdmin || user.tenantId) {
    throw forbidden('This action is restricted to platform administrators (no tenant membership).');
  }
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Tenant onboarding is platform-admin-gated now (no more public self-service) - requires a
   * valid tenant-less super-admin session, same as `PlatformController.provisionTenant` which
   * exposes the identical operation under `/platform-admin/tenants`. Kept here too (adapted,
   * not deleted) so this path still works for anything already wired to call it.
   */
  @ApiBearerAuth()
  @Post('register-tenant')
  registerTenant(@CurrentUser() user: AuthUser, @Body() dto: ProvisionTenantDto) {
    assertPlatformAdmin(user);
    return this.authService.provisionTenant(dto);
  }

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto, @Headers('user-agent') userAgent?: string) {
    return this.authService.login(dto, userAgent);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Public()
  @Post('guest-session')
  guestSession(@Body() dto: GuestSessionDto) {
    return this.authService.guestSession(dto);
  }

  @ApiBearerAuth()
  @Post('logout')
  logout(@CurrentUser() user: AuthUser) {
    return this.authService.logout(user.sessionId);
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  /**
   * Redirects to Google's consent screen. `PassportAuthGuard('google')` does the redirect
   * itself (nothing to do in the handler body) - it never completes `canActivate`, it throws
   * to issue the 302. Needs real GOOGLE_CLIENT_ID/SECRET env vars configured to actually work;
   * without them the redirect still fires but Google will reject the request.
   */
  @Public()
  @ApiExcludeEndpoint()
  @UseGuards(PassportAuthGuard('google'))
  @Get('google')
  googleAuth() {
    // unreachable: the guard redirects before this body runs
  }

  /**
   * Google's redirect target. By the time this runs, `PassportAuthGuard('google')` has already
   * exchanged the `code` for a profile (via passport-google-oauth20) and called
   * `GoogleStrategy.validate()`, which puts `{ email, fullName }` on `req.user`. We then match
   * that email to an EXISTING BusOS user only - social login never auto-creates an account
   * (see `AuthService.loginWithGoogle`).
   */
  @Public()
  @ApiExcludeEndpoint()
  @UseGuards(PassportAuthGuard('google'))
  @Get('google/callback')
  googleCallback(@Req() req: Request & { user: GoogleProfile }, @Headers('user-agent') userAgent?: string) {
    const email = req.user?.email;
    if (!email) {
      throw forbidden('Google did not share an email address for this account.');
    }
    return this.authService.loginWithGoogle(email, userAgent);
  }
}
