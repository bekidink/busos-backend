import { Injectable } from '@nestjs/common';
import { badRequest, conflict, notFound, rethrowInternalError } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type { CreateGoodsReceiptDto, CreatePurchaseOrderDto } from './purchase-order.dto.js';

const PO_INCLUDE = { lines: true, goodsReceipts: { include: { lines: true } } } as const;

/** Legal next statuses for a PurchaseOrder's approval leg - DRAFT -> SUBMITTED ->
 * (PENDING_APPROVAL ->) APPROVED/REJECTED. PENDING_APPROVAL has no manual transition out - it's
 * only left via syncApprovalStatus below, once services/approvals has a decision (same as
 * REJECTED being reachable only via syncRefundApprovalStatus in booking's own four-eyes gate).
 * The receive/invoice/close leg (APPROVED -> PARTIALLY_RECEIVED -> RECEIVED -> INVOICE_MATCHED
 * -> CLOSED) is driven by recordGoodsReceipt/invoiceMatch/close below rather than this generic
 * transition table, since it isn't a simple one-shot move. */
const APPROVAL_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['APPROVED', 'REJECTED', 'PENDING_APPROVAL'],
  PENDING_APPROVAL: [],
  APPROVED: [],
  REJECTED: [],
};

/**
 * Four-eyes approval gate (same pattern as booking's manual-refund gate - see
 * services/booking/src/booking.service.ts REFUND_APPROVAL_THRESHOLD_CENTS): a purchase order
 * whose totalAmountCents is at or above this amount can't be approved (and so can't be sent to
 * its supplier) until someone OTHER than the requester approves it via services/approvals - see
 * approve/syncApprovalStatus below. Hardcoded for now, same as the refund gate's own threshold
 * choice.
 */
const PURCHASE_ORDER_APPROVAL_THRESHOLD_CENTS = 200_000;

@Injectable()
export class PurchaseOrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  async create(tenantId: string, dto: CreatePurchaseOrderDto) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id: dto.supplierId, tenantId } });
    if (!supplier) throw notFound('Supplier');

    if (dto.requisitionId) {
      const requisition = await this.prisma.requisition.findFirst({ where: { id: dto.requisitionId, tenantId } });
      if (!requisition) throw notFound('Requisition');
      if (requisition.status !== 'APPROVED') {
        throw badRequest('requisition_not_approved', 'A purchase order can only be raised from an APPROVED requisition.');
      }
    }

    const totalAmountCents = dto.lines.reduce((sum, line) => sum + line.quantity * line.unitCostCents, 0);

    return this.prisma.purchaseOrder.create({
      data: {
        tenantId,
        supplierId: supplier.id,
        requisitionId: dto.requisitionId,
        currency: dto.currency ?? 'ETB',
        totalAmountCents,
        lines: {
          create: dto.lines.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            unitCostCents: line.unitCostCents,
          })),
        },
      },
      include: PO_INCLUDE,
    });
  }

  list(tenantId: string, filters: { status?: string; supplierId?: string }) {
    return this.prisma.purchaseOrder.findMany({
      where: { tenantId, status: filters.status as never, supplierId: filters.supplierId },
      include: PO_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPurchaseOrder(tenantId: string, purchaseOrderId: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id: purchaseOrderId, tenantId },
      include: PO_INCLUDE,
    });
    if (!po) throw notFound('PurchaseOrder');
    return po;
  }

  private async approvalTransition(tenantId: string, purchaseOrderId: string, next: 'SUBMITTED' | 'APPROVED' | 'REJECTED') {
    const po = await this.getPurchaseOrder(tenantId, purchaseOrderId);
    if (!APPROVAL_TRANSITIONS[po.status]?.includes(next)) {
      throw badRequest('invalid_transition', `Cannot move a purchase order from ${po.status} to ${next}.`);
    }
    return this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { status: next },
      include: PO_INCLUDE,
    });
  }

  submit(tenantId: string, purchaseOrderId: string) {
    return this.approvalTransition(tenantId, purchaseOrderId, 'SUBMITTED');
  }

  /**
   * At or above PURCHASE_ORDER_APPROVAL_THRESHOLD_CENTS, this does NOT move the PO straight to
   * APPROVED: it opens a four-eyes ApprovalRequest instead and parks the PO as
   * PENDING_APPROVAL - nothing is sent to the supplier yet. The requester (requestedByUserId)
   * can never be the one who approves it (enforced by services/approvals, not here - see its
   * ApprovalRequestService.decide) - once a different OWNER/ADMIN approves, syncApprovalStatus
   * below actually moves the PO to APPROVED.
   */
  async approve(tenantId: string, purchaseOrderId: string, requestedByUserId: string | null = null) {
    const po = await this.getPurchaseOrder(tenantId, purchaseOrderId);

    if (po.totalAmountCents >= PURCHASE_ORDER_APPROVAL_THRESHOLD_CENTS) {
      if (!APPROVAL_TRANSITIONS[po.status]?.includes('PENDING_APPROVAL')) {
        throw badRequest('invalid_transition', `Cannot move a purchase order from ${po.status} to PENDING_APPROVAL.`);
      }
      if (!requestedByUserId) {
        // approve is OWNER/ADMIN-only (never a guest token), so this only guards against a
        // future caller that forgets that.
        throw badRequest('requester_required', 'A large purchase order needs a known requester to open a four-eyes approval.');
      }

      let approval;
      try {
        approval = await this.peers.createApprovalRequest({
          tenantId,
          requestType: 'procurement.purchase_order_approval',
          referenceId: po.id,
          requestedByUserId,
          amountCents: po.totalAmountCents,
          reason: `Approval to send purchase order ${po.id} (${po.totalAmountCents} cents) to its supplier`,
        });
      } catch (error) {
        rethrowInternalError(error);
      }

      return this.prisma.purchaseOrder.update({
        where: { id: po.id },
        data: { status: 'PENDING_APPROVAL', approvalRequestId: approval.id },
        include: PO_INCLUDE,
      });
    }

    return this.approvalTransition(tenantId, purchaseOrderId, 'APPROVED');
  }

  reject(tenantId: string, purchaseOrderId: string) {
    return this.approvalTransition(tenantId, purchaseOrderId, 'REJECTED');
  }

  /**
   * Once a purchase order has been parked PENDING_APPROVAL (see approve above), this is how it
   * actually proceeds: no event bus wiring for this - the caller (a staff member, or a screen
   * that periodically calls this) explicitly asks "has this been decided yet?". PENDING is a
   * no-op (idempotent - safe to call repeatedly); APPROVED actually moves the PO to APPROVED
   * (clearing the way to send it to its supplier); REJECTED marks it terminal - the PO is left
   * untouched either way until APPROVED.
   */
  async syncApprovalStatus(tenantId: string, purchaseOrderId: string) {
    const po = await this.getPurchaseOrder(tenantId, purchaseOrderId);
    if (po.status !== 'PENDING_APPROVAL') return po;
    if (!po.approvalRequestId) {
      // Shouldn't happen (approve always sets this together with PENDING_APPROVAL) - guard
      // rather than crash on a null dereference below.
      throw conflict('approval_request_missing', 'This purchase order has no associated approval request to sync.');
    }

    const approval = await this.peers.getApprovalRequest(tenantId, po.approvalRequestId);

    if (approval.status === 'PENDING') return po;

    if (approval.status === 'REJECTED') {
      return this.prisma.purchaseOrder.update({
        where: { id: po.id },
        data: { status: 'REJECTED' },
        include: PO_INCLUDE,
      });
    }

    // APPROVED: now actually move it to APPROVED, same as the below-threshold path in approve above.
    return this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { status: 'APPROVED' },
      include: PO_INCLUDE,
    });
  }

  /**
   * Records a (possibly partial) physical receipt against a PO: validates every
   * named line belongs to this PO and isn't being over-received, then in one
   * transaction writes the GoodsReceipt + its lines, bumps each
   * PurchaseOrderLine.receivedQuantity, and recomputes the PO's overall status -
   * PARTIALLY_RECEIVED while any line is still short, RECEIVED once every line's
   * receivedQuantity has reached its ordered quantity.
   */
  async recordGoodsReceipt(tenantId: string, purchaseOrderId: string, receivedByUserId: string, dto: CreateGoodsReceiptDto) {
    const po = await this.getPurchaseOrder(tenantId, purchaseOrderId);
    if (po.status !== 'APPROVED' && po.status !== 'PARTIALLY_RECEIVED') {
      throw badRequest('invalid_state', `Cannot record a goods receipt against a purchase order in status ${po.status}.`);
    }

    const linesById = new Map(po.lines.map((line) => [line.id, line]));
    for (const receiptLine of dto.lines) {
      const line = linesById.get(receiptLine.purchaseOrderLineId);
      if (!line) throw notFound('PurchaseOrderLine');
      if (line.receivedQuantity + receiptLine.quantityReceived > line.quantity) {
        throw badRequest(
          'over_receipt',
          `Receiving ${receiptLine.quantityReceived} more of "${line.description}" would exceed the ordered quantity of ${line.quantity}.`,
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.goodsReceipt.create({
        data: {
          purchaseOrderId: po.id,
          receivedByUserId,
          note: dto.note,
          lines: {
            create: dto.lines.map((line) => ({
              purchaseOrderLineId: line.purchaseOrderLineId,
              quantityReceived: line.quantityReceived,
            })),
          },
        },
      });

      for (const receiptLine of dto.lines) {
        await tx.purchaseOrderLine.update({
          where: { id: receiptLine.purchaseOrderLineId },
          data: { receivedQuantity: { increment: receiptLine.quantityReceived } },
        });
      }

      const refreshedLines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: po.id } });
      const fullyReceived = refreshedLines.every((line) => line.receivedQuantity >= line.quantity);
      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: fullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
      });
    });

    return this.getPurchaseOrder(tenantId, purchaseOrderId);
  }

  async invoiceMatch(tenantId: string, purchaseOrderId: string) {
    const po = await this.getPurchaseOrder(tenantId, purchaseOrderId);
    if (po.status !== 'RECEIVED') {
      throw badRequest('invalid_state', 'Only a fully RECEIVED purchase order can be invoice-matched.');
    }
    return this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { status: 'INVOICE_MATCHED' },
      include: PO_INCLUDE,
    });
  }

  async close(tenantId: string, purchaseOrderId: string) {
    const po = await this.getPurchaseOrder(tenantId, purchaseOrderId);
    if (po.status !== 'INVOICE_MATCHED') {
      throw badRequest('invalid_state', 'Only an INVOICE_MATCHED purchase order can be closed.');
    }
    return this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { status: 'CLOSED' },
      include: PO_INCLUDE,
    });
  }
}
