import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

// Money always travels and is stored as integer minor units (cents), never a
// float — deliberately simpler than a full decimal-string ledger, since BusOS
// only needs ETB-scale fares and cash reconciliation, not multi-currency FX.

export const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export const IsCurrency = () =>
  applyDecorators(
    ApiProperty({ example: 'ETB', pattern: CURRENCY_PATTERN.source }),
    Matches(CURRENCY_PATTERN, { message: '$property must be an ISO 4217 code, e.g. ETB' }),
  );

/** 125050 -> "1,250.50" for display; arithmetic always stays in integer cents. */
export function formatCents(cents: number, currency = 'ETB'): string {
  const amount = (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${currency} ${amount}`;
}

/**
 * Splits `totalCents` across `weights` in proportion, so the parts always add
 * up to exactly `totalCents` (largest remainders get the leftover cent).
 */
export function allocateProRata(totalCents: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || weights.length === 0) return weights.map((_, i) => (i === 0 ? totalCents : 0));
  const base = weights.map((w) => Math.floor((totalCents * w) / sum));
  let left = totalCents - base.reduce((a, b) => a + b, 0);
  const order = weights
    .map((w, i) => ({ i, rem: (totalCents * w) % sum }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    base[i] = (base[i] ?? 0) + 1;
    left -= 1;
  }
  return base;
}
