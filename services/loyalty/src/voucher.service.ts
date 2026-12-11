import { Injectable } from '@nestjs/common';
import { badRequest, conflict, notFound } from '@busos/common';

import { Prisma } from './generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';
import type { CreateVoucherDto, RedeemVoucherDto, UpdateVoucherDto } from './voucher.dto.js';

type DiscountFields = { discountType: 'PERCENT' | 'FIXED_AMOUNT'; discountValue: number };

/** Percent is meaningless above 100; fixed-amount is just validated positive by the DTO. */
function assertDiscountValueInRange(discountType: string, discountValue: number) {
  if (discountType === 'PERCENT' && (discountValue < 1 || discountValue > 100)) {
    throw badRequest('invalid_discount_value', 'A PERCENT voucher must have discountValue between 1 and 100.');
  }
}

/** Without an order amount, a PERCENT voucher has no concrete cents figure to report - the
 * caller gets discountType/discountValue back instead and applies it itself. FIXED_AMOUNT
 * always has one: capped at the order amount when given, otherwise its face value. */
function computeDiscountCents(voucher: DiscountFields, amountCents?: number): number | null {
  if (voucher.discountType === 'FIXED_AMOUNT') {
    return amountCents != null ? Math.min(voucher.discountValue, amountCents) : voucher.discountValue;
  }
  return amountCents != null ? Math.round((amountCents * voucher.discountValue) / 100) : null;
}

@Injectable()
export class VoucherService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreateVoucherDto) {
    assertDiscountValueInRange(dto.discountType, dto.discountValue);
    try {
      return await this.prisma.voucher.create({
        data: {
          tenantId,
          code: dto.code,
          discountType: dto.discountType,
          discountValue: dto.discountValue,
          maxRedemptions: dto.maxRedemptions,
          expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw conflict('voucher_code_taken', `A voucher with code "${dto.code}" already exists for this tenant.`);
      }
      throw err;
    }
  }

  list(tenantId: string, filters: { status?: 'ACTIVE' | 'DISABLED' | 'EXPIRED' }) {
    return this.prisma.voucher.findMany({
      where: { tenantId, status: filters.status },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async requireVoucher(tenantId: string, voucherId: string) {
    const voucher = await this.prisma.voucher.findFirst({ where: { id: voucherId, tenantId } });
    if (!voucher) throw notFound('Voucher');
    return voucher;
  }

  async update(tenantId: string, voucherId: string, dto: UpdateVoucherDto) {
    const voucher = await this.requireVoucher(tenantId, voucherId);
    const discountValue = dto.discountValue ?? voucher.discountValue;
    assertDiscountValueInRange(voucher.discountType, discountValue);
    return this.prisma.voucher.update({
      where: { id: voucherId },
      data: {
        status: dto.status ?? voucher.status,
        discountValue,
        maxRedemptions: dto.maxRedemptions ?? voucher.maxRedemptions,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : voucher.expiresAt,
      },
    });
  }

  /**
   * No bypass for an invalid, disabled, expired or exhausted code - every rejection reason is
   * returned as a distinct, explicit error rather than silently falling through.
   */
  async redeem(tenantId: string, dto: RedeemVoucherDto) {
    return this.prisma.$transaction(async (tx) => {
      const voucher = await tx.voucher.findUnique({ where: { tenantId_code: { tenantId, code: dto.code } } });
      if (!voucher) throw notFound('Voucher');
      if (voucher.status !== 'ACTIVE') {
        throw conflict('voucher_not_active', `This voucher is ${voucher.status.toLowerCase()}.`);
      }
      if (voucher.expiresAt && voucher.expiresAt.getTime() <= Date.now()) {
        throw conflict('voucher_expired', 'This voucher has expired.');
      }
      if (voucher.maxRedemptions != null && voucher.redemptionCount >= voucher.maxRedemptions) {
        throw conflict('voucher_exhausted', 'This voucher has reached its redemption limit.');
      }

      const updated = await tx.voucher.update({
        where: { id: voucher.id },
        data: { redemptionCount: { increment: 1 } },
      });
      const redemption = await tx.voucherRedemption.create({
        data: {
          voucherId: voucher.id,
          bookingId: dto.bookingId,
          customerIdentifier: dto.customerIdentifier,
        },
      });

      const discountCents = computeDiscountCents(voucher, dto.amountCents);
      return {
        voucher: updated,
        redemption,
        discount: { discountType: voucher.discountType, discountValue: voucher.discountValue, discountCents },
      };
    });
  }
}
