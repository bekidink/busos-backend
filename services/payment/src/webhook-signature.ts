import { createHmac, timingSafeEqual } from 'node:crypto';

/** Canonical JSON (sorted keys) so the signer and verifier always hash the same bytes. */
function canonicalize(payload: object): string {
  return JSON.stringify(payload, Object.keys(payload).sort());
}

export function signWebhookPayload(secret: string, payload: object): string {
  return createHmac('sha256', secret).update(canonicalize(payload)).digest('hex');
}

export function verifyWebhookSignature(secret: string, payload: object, signature: string): boolean {
  const expected = Buffer.from(signWebhookPayload(secret, payload), 'hex');
  const actual = Buffer.from(signature, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
