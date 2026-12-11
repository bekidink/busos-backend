import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, type Profile, type VerifyCallback } from 'passport-google-oauth20';

import { env } from '../config.js';

export interface GoogleProfile {
  email: string | undefined;
  fullName: string | undefined;
}

/**
 * Wraps passport-google-oauth20's OAuth2 strategy: it does the authorization-code exchange and
 * profile fetch, we just pick out the fields `AuthService.loginWithGoogle` needs. Falls back to
 * placeholder credentials when GOOGLE_CLIENT_ID/SECRET aren't set so the app can still boot in
 * environments with no Google OAuth app configured - the `/auth/google` route will still redirect,
 * it just won't complete a real round-trip against Google until real credentials are supplied.
 */
@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor() {
    super({
      clientID: env.GOOGLE_CLIENT_ID || 'not-configured',
      clientSecret: env.GOOGLE_CLIENT_SECRET || 'not-configured',
      callbackURL: env.GOOGLE_CALLBACK_URL,
      scope: ['email', 'profile'],
    });
  }

  validate(_accessToken: string, _refreshToken: string, profile: Profile, done: VerifyCallback) {
    const email = profile.emails?.[0]?.value;
    const fullName = profile.displayName;
    done(null, { email, fullName } satisfies GoogleProfile);
  }
}
