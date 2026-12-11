import { Injectable } from '@nestjs/common';
import { badRequest, conflict, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateLoyaltyAccountDto, EarnPointsDto, RedeemPointsDto } from './loyalty-account.dto.js';

const DEFAULT_EXPIRY_DAYS = 365;
const RECENT_LEDGER_LIMIT = 20;

@Injectable()
export class LoyaltyAccountService {
  constructor(private readonly prisma: PrismaService) {}

  /** Find-or-create by (tenantId, customerIdentifier) - a customer never ends up with two wallets. */
  async findOrCreate(tenantId: string, dto: CreateLoyaltyAccountDto) {
    const existing = await this.prisma.loyaltyAccount.findUnique({
      where: { tenantId_customerIdentifier: { tenantId, customerIdentifier: dto.customerIdentifier } },
    });
    if (existing) return existing;
    return this.prisma.loyaltyAccount.create({
      data: { tenantId, customerIdentifier: dto.customerIdentifier },
    });
  }

  private async requireAccount(tenantId: string, accountId: string) {
    const account = await this.prisma.loyaltyAccount.findFirst({ where: { id: accountId, tenantId } });
    if (!account) throw notFound('Loyalty account');
    return account;
  }

  async getAccount(tenantId: string, accountId: string) {
    const account = await this.requireAccount(tenantId, accountId);
    const ledgerEntries = await this.prisma.loyaltyLedgerEntry.findMany({
      where: { loyaltyAccountId: account.id },
      orderBy: { createdAt: 'desc' },
      take: RECENT_LEDGER_LIMIT,
    });
    return { ...account, ledgerEntries };
  }

  async getLedger(tenantId: string, accountId: string) {
    const account = await this.requireAccount(tenantId, accountId);
    return this.prisma.loyaltyLedgerEntry.findMany({
      where: { loyaltyAccountId: account.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async earn(tenantId: string, accountId: string, dto: EarnPointsDto) {
    await this.requireAccount(tenantId, accountId);
    const expiresAt = new Date();
    expiresAt.setUTCDate(expiresAt.getUTCDate() + (dto.expiresInDays ?? DEFAULT_EXPIRY_DAYS));

    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.loyaltyLedgerEntry.create({
        data: {
          loyaltyAccountId: accountId,
          type: 'EARNED',
          points: dto.points,
          bookingId: dto.bookingId,
          expiresAt,
          note: dto.note,
        },
      });
      const account = await tx.loyaltyAccount.update({
        where: { id: accountId },
        data: { pointsBalance: { increment: dto.points } },
      });
      return { account, entry };
    });
  }

  async redeem(tenantId: string, accountId: string, dto: RedeemPointsDto) {
    const account = await this.requireAccount(tenantId, accountId);
    // Hard rule, no overdraft/bypass: a redemption can never exceed the account's current balance.
    if (dto.points > account.pointsBalance) {
      throw conflict(
        'insufficient_points',
        `This account has ${account.pointsBalance} points; cannot redeem ${dto.points}.`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.loyaltyLedgerEntry.create({
        data: {
          loyaltyAccountId: accountId,
          type: 'REDEEMED',
          points: -dto.points,
          bookingId: dto.bookingId,
          note: dto.note,
        },
      });
      const updated = await tx.loyaltyAccount.update({
        where: { id: accountId },
        data: { pointsBalance: { decrement: dto.points } },
      });
      return { account: updated, entry };
    });
  }

  /**
   * Housekeeping endpoint, callable any time: finds every EARNED entry whose `expiresAt` has
   * passed and that has no offsetting entry yet (neither a prior EXPIRED entry from a previous
   * run, nor a REVERSED entry undoing it - either way, those points have already left the
   * balance once and must not leave it again), posts a matching EXPIRED entry per source entry,
   * and decrements the balance by the total. Idempotent: a second run finds nothing left to do.
   */
  async expireDue(tenantId: string, accountId: string) {
    const existingAccount = await this.requireAccount(tenantId, accountId);
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const due = await tx.loyaltyLedgerEntry.findMany({
        where: {
          loyaltyAccountId: accountId,
          type: 'EARNED',
          expiresAt: { lte: now },
          offsettingEntries: { none: {} },
        },
        orderBy: { createdAt: 'asc' },
      });

      let totalExpired = 0;
      const expiredEntries = [];
      for (const source of due) {
        totalExpired += source.points;
        expiredEntries.push(
          await tx.loyaltyLedgerEntry.create({
            data: {
              loyaltyAccountId: accountId,
              type: 'EXPIRED',
              points: -source.points,
              offsetOfEntryId: source.id,
              note: `Expired ${source.points} point(s) earned ${source.createdAt.toISOString()}`,
            },
          }),
        );
      }

      const account =
        totalExpired > 0
          ? await tx.loyaltyAccount.update({
              where: { id: accountId },
              data: { pointsBalance: { decrement: totalExpired } },
            })
          : existingAccount;

      return { account, expiredEntries, pointsExpired: totalExpired };
    });
  }

  /**
   * Undoes a specific prior entry's point effect - e.g. for a cancelled booking that had
   * already earned or redeemed points. Refuses a double-reversal of the same entry, and
   * refuses to reverse a REVERSED entry itself (no reversal chains).
   */
  async reverse(tenantId: string, accountId: string, ledgerEntryId: string) {
    await this.requireAccount(tenantId, accountId);
    const target = await this.prisma.loyaltyLedgerEntry.findFirst({
      where: { id: ledgerEntryId, loyaltyAccountId: accountId },
      include: { offsettingEntries: true },
    });
    if (!target) throw notFound('Ledger entry');
    if (target.type === 'REVERSED') {
      throw badRequest('cannot_reverse_a_reversal', 'A REVERSED entry cannot itself be reversed.');
    }
    if (target.offsettingEntries.some((e) => e.type === 'REVERSED')) {
      throw conflict('already_reversed', 'This ledger entry has already been reversed.');
    }

    const reversalPoints = -target.points;
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.loyaltyLedgerEntry.create({
        data: {
          loyaltyAccountId: accountId,
          type: 'REVERSED',
          points: reversalPoints,
          bookingId: target.bookingId,
          offsetOfEntryId: target.id,
          note: `Reversal of ${target.type} entry ${target.id}`,
        },
      });
      const account = await tx.loyaltyAccount.update({
        where: { id: accountId },
        data: { pointsBalance: { increment: reversalPoints } },
      });
      return { account, entry };
    });
  }
}
