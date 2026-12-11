import { createHmac, timingSafeEqual } from 'node:crypto';

import { env } from '../config.js';

/**
 * The OIDC `state` param for the enterprise-SSO authorization-code flow.
 *
 * Approach: a self-contained, HMAC-signed token (not a bare DB-row id) that embeds exactly the
 * identifiers the callback needs to resolve this attempt - `attemptId` (the `SsoLoginAttempt` row
 * created at redirect time), plus `tenantId`/`providerId` so the callback can re-validate that the
 * attempt really belongs to the provider/tenant it's being used against. Signing (not encryption)
 * is enough: nothing in the payload is secret, we only need to guarantee the browser can't tamper
 * with it or fabricate one from scratch.
 *
 * Format: `base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload, SSO_STATE_SECRET))`.
 *
 * Forgery resistance: producing a valid signature requires `SSO_STATE_SECRET`, which only this
 * service holds (never sent to the browser or the IdP) - an attacker who doesn't know it cannot
 * construct a state value that `verifySsoState` will accept, no matter what attemptId/tenantId/
 * providerId they guess.
 *
 * Replay resistance: two layers.
 *  1. `exp` bounds the token to a short validity window (see STATE_TTL_MS) - a state value found
 *     in, say, a referrer header or proxy log is useless after that window closes.
 *  2. More importantly, `SsoAuthService` only ever accepts a state whose `SsoLoginAttempt` row is
 *     still in the `INITIATED` outcome, and flips it to a terminal outcome (`SUCCEEDED` / one of
 *     the `FAILED_*` values) via an atomic `updateMany({ where: { outcome: 'INITIATED' } })` at
 *     the point of use. So even within the TTL window, a given state value can be redeemed at
 *     most once - a second callback call with the same state hits a row that is no longer
 *     `INITIATED` and is rejected, regardless of whether the signature/expiry still check out.
 */

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes - enough time to complete the IdP's login UI

export interface SsoStatePayload {
  attemptId: string;
  tenantId: string;
  providerId: string;
  exp: number; // epoch ms
}

function sign(encodedPayload: string): string {
  return createHmac('sha256', env.SSO_STATE_SECRET).update(encodedPayload).digest('base64url');
}

export function issueSsoState(params: { attemptId: string; tenantId: string; providerId: string }): string {
  const payload: SsoStatePayload = { ...params, exp: Date.now() + STATE_TTL_MS };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${encodedPayload}.${sign(encodedPayload)}`;
}

/** Returns the decoded payload if `state` carries a valid, unexpired signature - null otherwise.
 * Does NOT check the attempt's outcome; callers must still re-check that in the database (see the
 * replay-resistance note above) before treating the login as authenticated. */
export function verifySsoState(state: string): SsoStatePayload | null {
  const parts = state.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts as [string, string];

  const expectedSignature = sign(encodedPayload);
  const given = Buffer.from(signature);
  const expected = Buffer.from(expectedSignature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<SsoStatePayload>;
    if (
      typeof payload.attemptId !== 'string' ||
      typeof payload.tenantId !== 'string' ||
      typeof payload.providerId !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    if (payload.exp < Date.now()) return null;
    return payload as SsoStatePayload;
  } catch {
    return null;
  }
}
