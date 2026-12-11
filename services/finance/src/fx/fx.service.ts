import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from '../prisma.service.js';
import type { CreateExchangeRateDto, ListExchangeRatesDto } from './fx.dto.js';

/**
 * Manual FX rate book + conversion. No external FX-provider integration in this release - every
 * ExchangeRate row is staff-entered (`source` is a free-text label, e.g. "manual"). `convert`
 * looks up the single most recent rate for the exact (from, to) pair at or before the requested
 * instant; it does NOT synthesize an inverse rate from the opposite pair, nor interpolate between
 * rates - if the tenant only ever entered ETB->USD and asks to convert USD->ETB, that is a 404
 * until a USD->ETB row is entered directly. This keeps the conversion primitive simple and
 * auditable (exactly one row explains every conversion) at the cost of requiring both directions
 * to be entered if both are needed.
 */
@Injectable()
export class FxService {
  constructor(private readonly prisma: PrismaService) {}

  /** Upserts bare Currency rows (2-decimal-place default) for both sides of a rate if they don't
   * exist yet, so `POST /finance/fx/rates` works standalone without a separate currency-creation
   * step - currency metadata (name, decimalPlaces) can be refined later via a direct update. */
  private async ensureCurrencyExists(code: string): Promise<void> {
    await this.prisma.currency.upsert({
      where: { code },
      update: {},
      create: { code, name: code },
    });
  }

  async createRate(dto: CreateExchangeRateDto) {
    const baseCurrencyCode = dto.baseCurrencyCode.toUpperCase();
    const quoteCurrencyCode = dto.quoteCurrencyCode.toUpperCase();
    await Promise.all([this.ensureCurrencyExists(baseCurrencyCode), this.ensureCurrencyExists(quoteCurrencyCode)]);

    return this.prisma.exchangeRate.create({
      data: {
        baseCurrencyCode,
        quoteCurrencyCode,
        rate: dto.rate,
        effectiveAt: new Date(dto.effectiveAt),
        source: dto.source ?? 'manual',
      },
    });
  }

  listRates(filters: ListExchangeRatesDto) {
    return this.prisma.exchangeRate.findMany({
      where: {
        baseCurrencyCode: filters.baseCurrencyCode?.toUpperCase(),
        quoteCurrencyCode: filters.quoteCurrencyCode?.toUpperCase(),
      },
      orderBy: { effectiveAt: 'desc' },
    });
  }

  /** The most recent rate for (base, quote) with effectiveAt <= at. */
  private async findRateAtOrBefore(baseCurrencyCode: string, quoteCurrencyCode: string, at: Date) {
    return this.prisma.exchangeRate.findFirst({
      where: { baseCurrencyCode, quoteCurrencyCode, effectiveAt: { lte: at } },
      orderBy: { effectiveAt: 'desc' },
    });
  }

  /** Converts amountCents from `from` to `to` using the latest manually-entered rate at or before
   * `at` (defaults to now). Identity conversion (from === to) always succeeds with rate 1, even
   * with no rate rows at all, since no real conversion is happening. */
  async convert(amountCents: number, from: string, to: string, at?: string) {
    const baseCurrencyCode = from.toUpperCase();
    const quoteCurrencyCode = to.toUpperCase();
    const asOf = at ? new Date(at) : new Date();

    if (baseCurrencyCode === quoteCurrencyCode) {
      return {
        amountCents,
        from: baseCurrencyCode,
        to: quoteCurrencyCode,
        at: asOf.toISOString(),
        rate: 1,
        convertedAmountCents: amountCents,
        rateEffectiveAt: null as string | null,
        source: 'identity',
      };
    }

    const rateRow = await this.findRateAtOrBefore(baseCurrencyCode, quoteCurrencyCode, asOf);
    if (!rateRow) {
      throw notFound(`An exchange rate for ${baseCurrencyCode} -> ${quoteCurrencyCode} at or before ${asOf.toISOString()}`);
    }

    const rate = Number(rateRow.rate);
    const convertedAmountCents = Math.round(amountCents * rate);

    return {
      amountCents,
      from: baseCurrencyCode,
      to: quoteCurrencyCode,
      at: asOf.toISOString(),
      rate,
      convertedAmountCents,
      rateEffectiveAt: rateRow.effectiveAt.toISOString(),
      source: rateRow.source,
    };
  }
}
