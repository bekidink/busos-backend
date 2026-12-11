import { Injectable } from '@nestjs/common';
import { badRequest, conflict, notFound, rethrowInternalError } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type { CorporateAccountStatus, CorporateInvoiceStatus } from './generated/prisma/enums.js';
import type {
  CreateAgentDto,
  CreateApprovedTravellerDto,
  CreateBrokerCommissionDto,
  CreateBrokerDto,
  CreateCorporateAccountDto,
  CreateCorporateChargeDto,
  GenerateCorporateInvoiceDto,
  ListBrokerCommissionsQueryDto,
  UpdateBrokerDto,
  UpdateCorporateAccountDto,
  UpdateCorporateInvoiceDto,
} from './sales.dto.js';

const CORPORATE_STATUSES_BLOCKING_CHARGES = new Set<CorporateAccountStatus>(['CREDIT_HOLD', 'SUSPENDED', 'CLOSED']);
const UNPAID_INVOICE_STATUSES: CorporateInvoiceStatus[] = ['DRAFT', 'ISSUED', 'OVERDUE'];

/**
 * Four-eyes approval gate (same pattern as booking's manual-refund gate - see
 * services/booking/src/booking.service.ts REFUND_APPROVAL_THRESHOLD_CENTS): a credit-limit
 * increase of at least this amount can't take effect until someone OTHER than the requester
 * approves it via services/approvals - see updateCorporateAccount/syncCreditLimitApprovalStatus
 * below. Hardcoded for now (1,000 ETB in cents), same as the refund gate's own threshold choice.
 */
const CREDIT_LIMIT_INCREASE_APPROVAL_THRESHOLD_CENTS = 100_000;

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  createBroker(tenantId: string, dto: CreateBrokerDto) {
    return this.prisma.broker.create({ data: { tenantId, ...dto } });
  }

  listBrokers(tenantId: string, filters: { active?: boolean; branchId?: string }) {
    return this.prisma.broker.findMany({ where: { tenantId, active: filters.active, branchId: filters.branchId }, orderBy: { name: 'asc' } });
  }

  async setBrokerActive(tenantId: string, brokerId: string, active: boolean) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');
    return this.prisma.broker.update({ where: { id: brokerId }, data: { active } });
  }

  async updateBroker(tenantId: string, brokerId: string, dto: UpdateBrokerDto) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');
    return this.prisma.broker.update({ where: { id: brokerId }, data: dto });
  }

  async getBrokerLedger(tenantId: string, brokerId: string, filters: { from?: string; to?: string }) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');

    const bookings = await this.peers.listConfirmedBookingsFor(tenantId, { brokerId, ...filters });
    const totalSalesCents = bookings.reduce((sum, b) => sum + b.totalAmountCents, 0);
    const commissionCents = Math.round((totalSalesCents * broker.commissionBps) / 10_000);
    return { brokerId, bookingCount: bookings.length, totalSalesCents, commissionBps: broker.commissionBps, commissionCents, bookings };
  }

  /**
   * Records a commission accrual for a broker-attributed sale (e.g. called by
   * an internal hook from booking/finance when such a sale completes, or
   * entered manually). `amountCents` is computed from the broker's current
   * `commissionBps` when `saleAmountCents` is given instead of an explicit
   * `amountCents`.
   */
  async recordBrokerCommission(tenantId: string, brokerId: string, dto: CreateBrokerCommissionDto) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');

    let amountCents = dto.amountCents;
    if (amountCents === undefined) {
      if (dto.saleAmountCents === undefined) {
        throw badRequest('amount_required', 'Provide either amountCents or saleAmountCents.');
      }
      amountCents = Math.round((dto.saleAmountCents * broker.commissionBps) / 10_000);
    }

    return this.prisma.brokerCommissionLedgerEntry.create({
      data: {
        tenantId,
        brokerId,
        bookingId: dto.bookingId,
        saleAmountCents: dto.saleAmountCents,
        amountCents,
      },
    });
  }

  async listBrokerCommissions(tenantId: string, brokerId: string, filters: ListBrokerCommissionsQueryDto) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');

    return this.prisma.brokerCommissionLedgerEntry.findMany({
      where: {
        tenantId,
        brokerId,
        status: filters.status,
        createdAt: {
          gte: filters.dateFrom ? new Date(filters.dateFrom) : undefined,
          lte: filters.dateTo ? new Date(filters.dateTo) : undefined,
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getBrokerCommissionSummary(tenantId: string, brokerId: string) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');

    const grouped = await this.prisma.brokerCommissionLedgerEntry.groupBy({
      by: ['status'],
      where: { tenantId, brokerId },
      _sum: { amountCents: true },
      _count: { _all: true },
    });

    const byStatus = { PENDING: { totalCents: 0, count: 0 }, PAID: { totalCents: 0, count: 0 } };
    for (const row of grouped) {
      byStatus[row.status] = { totalCents: row._sum.amountCents ?? 0, count: row._count._all };
    }

    return {
      brokerId,
      pendingCents: byStatus.PENDING.totalCents,
      pendingCount: byStatus.PENDING.count,
      paidCents: byStatus.PAID.totalCents,
      paidCount: byStatus.PAID.count,
    };
  }

  async markBrokerCommissionPaid(tenantId: string, brokerId: string, entryId: string) {
    const entry = await this.prisma.brokerCommissionLedgerEntry.findFirst({ where: { id: entryId, brokerId, tenantId } });
    if (!entry) throw notFound('Commission entry');
    if (entry.status === 'PAID') throw conflict('already_paid', 'This commission entry has already been marked paid.');

    return this.prisma.brokerCommissionLedgerEntry.update({
      where: { id: entryId },
      data: { status: 'PAID', paidAt: new Date() },
    });
  }

  createAgent(tenantId: string, dto: CreateAgentDto) {
    return this.prisma.agent.create({ data: { tenantId, ...dto } });
  }

  listAgents(tenantId: string, filters: { active?: boolean; branchId?: string }) {
    return this.prisma.agent.findMany({ where: { tenantId, active: filters.active, branchId: filters.branchId }, orderBy: { name: 'asc' } });
  }

  async setAgentActive(tenantId: string, agentId: string, active: boolean) {
    const agent = await this.prisma.agent.findFirst({ where: { id: agentId, tenantId } });
    if (!agent) throw notFound('Agent');
    return this.prisma.agent.update({ where: { id: agentId }, data: { active } });
  }

  async getAgentLedger(tenantId: string, agentId: string, filters: { from?: string; to?: string }) {
    const agent = await this.prisma.agent.findFirst({ where: { id: agentId, tenantId } });
    if (!agent) throw notFound('Agent');

    const bookings = await this.peers.listConfirmedBookingsFor(tenantId, { agentId, ...filters });
    const totalSalesCents = bookings.reduce((sum, b) => sum + b.totalAmountCents, 0);
    const commissionCents = Math.round((totalSalesCents * agent.commissionBps) / 10_000);
    return { agentId, bookingCount: bookings.length, totalSalesCents, commissionBps: agent.commissionBps, commissionCents, bookings };
  }

  // --- Corporate accounts (B2B on-account billing) ------------------------

  createCorporateAccount(tenantId: string, dto: CreateCorporateAccountDto) {
    return this.prisma.corporateAccount.create({ data: { tenantId, ...dto } });
  }

  listCorporateAccounts(tenantId: string, filters: { status?: CorporateAccountStatus }) {
    return this.prisma.corporateAccount.findMany({
      where: { tenantId, status: filters.status },
      orderBy: { companyName: 'asc' },
    });
  }

  async getCorporateAccountOrThrow(tenantId: string, corporateAccountId: string) {
    const account = await this.prisma.corporateAccount.findFirst({ where: { id: corporateAccountId, tenantId } });
    if (!account) throw notFound('Corporate account');
    return account;
  }

  /**
   * At or above CREDIT_LIMIT_INCREASE_APPROVAL_THRESHOLD_CENTS, a requested increase to
   * creditLimitCents does NOT apply yet: it opens a four-eyes ApprovalRequest instead and parks
   * the increase as PENDING_APPROVAL (every other field in `dto`, e.g. status/contact details,
   * still applies immediately - only the credit-limit increase itself is gated). The requester
   * (requestedByUserId) can never be the one who approves it (enforced by services/approvals, not
   * here - see its ApprovalRequestService.decide) - once a different OWNER/ADMIN approves,
   * syncCreditLimitApprovalStatus below actually raises the limit.
   */
  async updateCorporateAccount(
    tenantId: string,
    corporateAccountId: string,
    dto: UpdateCorporateAccountDto,
    requestedByUserId: string | null = null,
  ) {
    const account = await this.getCorporateAccountOrThrow(tenantId, corporateAccountId);

    const increaseCents = dto.creditLimitCents !== undefined ? dto.creditLimitCents - account.creditLimitCents : 0;

    if (increaseCents >= CREDIT_LIMIT_INCREASE_APPROVAL_THRESHOLD_CENTS) {
      if (account.creditLimitApprovalStatus === 'PENDING_APPROVAL') {
        throw conflict(
          'credit_limit_increase_already_pending',
          'This corporate account already has a credit-limit increase awaiting approval.',
        );
      }
      if (!requestedByUserId) {
        // updateCorporateAccount is staff-only (Roles OWNER/ADMIN), so this only guards against
        // a future caller that forgets that.
        throw badRequest('requester_required', 'A large credit-limit increase needs a known requester to open a four-eyes approval.');
      }

      const { creditLimitCents: _pendingCreditLimitCents, ...otherFields } = dto;
      let approval;
      try {
        approval = await this.peers.createApprovalRequest({
          tenantId,
          requestType: 'sales.credit_limit_increase',
          referenceId: corporateAccountId,
          requestedByUserId,
          amountCents: increaseCents,
          reason: `Credit limit increase for ${account.companyName}: ${account.creditLimitCents} -> ${dto.creditLimitCents} cents`,
        });
      } catch (error) {
        rethrowInternalError(error);
      }

      return this.prisma.corporateAccount.update({
        where: { id: corporateAccountId },
        data: {
          ...otherFields,
          pendingCreditLimitCents: dto.creditLimitCents,
          creditLimitApprovalStatus: 'PENDING_APPROVAL',
          creditLimitApprovalRequestId: approval.id,
        },
      });
    }

    return this.prisma.corporateAccount.update({ where: { id: corporateAccountId }, data: dto });
  }

  /**
   * Once a credit-limit increase has been parked PENDING_APPROVAL (see updateCorporateAccount
   * above), this is how it actually proceeds: no event bus wiring for this - the caller
   * explicitly asks "has this been decided yet?". PENDING is a no-op (idempotent - safe to call
   * repeatedly); APPROVED actually raises creditLimitCents; REJECTED clears the pending request,
   * leaving creditLimitCents untouched either way until APPROVED.
   */
  async syncCreditLimitApprovalStatus(tenantId: string, corporateAccountId: string) {
    const account = await this.getCorporateAccountOrThrow(tenantId, corporateAccountId);
    if (account.creditLimitApprovalStatus !== 'PENDING_APPROVAL') return account;
    if (!account.creditLimitApprovalRequestId) {
      // Shouldn't happen (updateCorporateAccount always sets this together with
      // PENDING_APPROVAL) - guard rather than crash on a null dereference below.
      throw conflict('approval_request_missing', 'This corporate account has no associated approval request to sync.');
    }

    const approval = await this.peers.getApprovalRequest(tenantId, account.creditLimitApprovalRequestId);

    if (approval.status === 'PENDING') return account;

    if (approval.status === 'REJECTED') {
      return this.prisma.corporateAccount.update({
        where: { id: account.id },
        data: { creditLimitApprovalStatus: null, pendingCreditLimitCents: null },
      });
    }

    // APPROVED: now actually raise the limit, same as the below-threshold path in
    // updateCorporateAccount above.
    if (account.pendingCreditLimitCents === null) {
      throw conflict('pending_credit_limit_missing', 'This corporate account has no pending credit-limit increase to apply.');
    }
    return this.prisma.corporateAccount.update({
      where: { id: account.id },
      data: {
        creditLimitCents: account.pendingCreditLimitCents,
        pendingCreditLimitCents: null,
        creditLimitApprovalStatus: null,
      },
    });
  }

  async addApprovedTraveller(tenantId: string, corporateAccountId: string, dto: CreateApprovedTravellerDto) {
    await this.getCorporateAccountOrThrow(tenantId, corporateAccountId);
    return this.prisma.approvedTraveller.create({ data: { corporateAccountId, ...dto } });
  }

  async listApprovedTravellers(tenantId: string, corporateAccountId: string) {
    await this.getCorporateAccountOrThrow(tenantId, corporateAccountId);
    return this.prisma.approvedTraveller.findMany({ where: { corporateAccountId }, orderBy: { name: 'asc' } });
  }

  /**
   * Outstanding balance = uninvoiced charges (invoiceId still null) + totals
   * of any invoice not yet PAID (DRAFT/ISSUED/OVERDUE). A DRAFT invoice's own
   * charges already carry invoiceId, so they're excluded from the first sum
   * and only counted once, via the invoice total.
   */
  async getCorporateOutstandingBalanceCents(tenantId: string, corporateAccountId: string) {
    const [uninvoiced, unpaidInvoices] = await Promise.all([
      this.prisma.corporateBookingCharge.aggregate({
        where: { tenantId, corporateAccountId, invoiceId: null },
        _sum: { amountCents: true },
      }),
      this.prisma.corporateInvoice.aggregate({
        where: { tenantId, corporateAccountId, status: { in: UNPAID_INVOICE_STATUSES } },
        _sum: { totalAmountCents: true },
      }),
    ]);
    return (uninvoiced._sum.amountCents ?? 0) + (unpaidInvoices._sum.totalAmountCents ?? 0);
  }

  async recordCorporateCharge(tenantId: string, corporateAccountId: string, dto: CreateCorporateChargeDto) {
    const account = await this.getCorporateAccountOrThrow(tenantId, corporateAccountId);

    if (CORPORATE_STATUSES_BLOCKING_CHARGES.has(account.status)) {
      throw conflict('account_not_chargeable', `Corporate account status is ${account.status}; charges cannot be recorded.`);
    }

    const outstandingCents = await this.getCorporateOutstandingBalanceCents(tenantId, corporateAccountId);
    if (outstandingCents + dto.amountCents > account.creditLimitCents) {
      throw conflict(
        'credit_limit_exceeded',
        `This charge would bring the outstanding balance to ${outstandingCents + dto.amountCents} cents, exceeding the credit limit of ${account.creditLimitCents} cents.`,
      );
    }

    return this.prisma.corporateBookingCharge.create({
      data: {
        tenantId,
        corporateAccountId,
        bookingId: dto.bookingId,
        amountCents: dto.amountCents,
      },
    });
  }

  async generateCorporateInvoice(tenantId: string, corporateAccountId: string, dto: GenerateCorporateInvoiceDto) {
    await this.getCorporateAccountOrThrow(tenantId, corporateAccountId);

    const periodStart = new Date(dto.periodStart);
    const periodEnd = new Date(dto.periodEnd);
    if (periodEnd < periodStart) throw badRequest('invalid_period', 'periodEnd must not be before periodStart.');

    const charges = await this.prisma.corporateBookingCharge.findMany({
      where: {
        tenantId,
        corporateAccountId,
        invoiceId: null,
        chargedAt: { gte: periodStart, lte: periodEnd },
      },
    });

    const totalAmountCents = charges.reduce((sum, c) => sum + c.amountCents, 0);

    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.corporateInvoice.create({
        data: { tenantId, corporateAccountId, periodStart, periodEnd, totalAmountCents, status: 'DRAFT' },
      });
      if (charges.length > 0) {
        await tx.corporateBookingCharge.updateMany({
          where: { id: { in: charges.map((c) => c.id) } },
          data: { invoiceId: invoice.id },
        });
      }
      return { ...invoice, chargeCount: charges.length };
    });
  }

  async listCorporateInvoices(tenantId: string, corporateAccountId: string) {
    await this.getCorporateAccountOrThrow(tenantId, corporateAccountId);
    return this.prisma.corporateInvoice.findMany({ where: { tenantId, corporateAccountId }, orderBy: { periodStart: 'desc' } });
  }

  async getCorporateInvoiceOrThrow(tenantId: string, invoiceId: string) {
    const invoice = await this.prisma.corporateInvoice.findFirst({
      where: { id: invoiceId, tenantId },
      include: { charges: true },
    });
    if (!invoice) throw notFound('Corporate invoice');
    return invoice;
  }

  async updateCorporateInvoice(tenantId: string, invoiceId: string, dto: UpdateCorporateInvoiceDto) {
    const invoice = await this.getCorporateInvoiceOrThrow(tenantId, invoiceId);

    const data: { status: CorporateInvoiceStatus; issuedAt?: Date; dueAt?: Date } = { status: dto.status };
    if (dto.status === 'ISSUED' && !invoice.issuedAt) {
      data.issuedAt = new Date();
    }
    if (dto.dueAt) {
      data.dueAt = new Date(dto.dueAt);
    }

    return this.prisma.corporateInvoice.update({ where: { id: invoiceId }, data });
  }
}
