import { createHash, randomBytes } from 'node:crypto';

/** Opaque `<sessionId>.<secret>` token; only the hash of `secret` is stored. */
export function issueRefreshToken(sessionId: string): { token: string; tokenHash: string } {
  const secret = randomBytes(32).toString('base64url');
  return { token: `${sessionId}.${secret}`, tokenHash: hashSecret(secret) };
}

export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

export function parseRefreshToken(token: string): { sessionId: string; secret: string } | null {
  const i = token.indexOf('.');
  if (i <= 0) return null;
  return { sessionId: token.slice(0, i), secret: token.slice(i + 1) };
}
