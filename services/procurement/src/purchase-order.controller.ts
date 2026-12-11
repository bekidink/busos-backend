import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { PurchaseOrderService } from './purchase-order.service.js';
import { CreateGoodsReceiptDto, CreatePurchaseOrderDto } from './purchase-order.dto.js';

/** Committed orders placed with a Supplier, optionally raised from an APPROVED
 * Requisition, through approval, physical receipt and invoice-match to close.
 * Creation/receiving is broad staff (same set as SupplierController/RequisitionController);
 * approval, invoice-match and close require OWNER/ADMIN spending authority. */
@ApiBearerAuth()
@ApiTags('purchase-orders')
@Controller('purchase-orders')
export class PurchaseOrderController {
  constructor(private readonly purchaseOrders: PurchaseOrderService) {}

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreatePurchaseOrderDto) {
    return this.purchaseOrders.create(tenantId, dto);
  }

  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('status')
    status?:
      | 'DRAFT'
      | 'SUBMITTED'
      | 'PENDING_APPROVAL'
      | 'APPROVED'
      | 'REJECTED'
      | 'PARTIALLY_RECEIVED'
      | 'RECEIVED'
      | 'INVOICE_MATCHED'
      | 'CLOSED'
      | 'CANCELLED',
    @Query('supplierId') supplierId?: string,
  ) {
    return this.purchaseOrders.list(tenantId, { status, supplierId });
  }

  @Get(':id')
  getOne(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrders.getPurchaseOrder(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Patch(':id/submit')
  submit(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrders.submit(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/approve')
  approve(@CurrentTenantId() tenantId: string, @Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.purchaseOrders.approve(tenantId, id, user.isGuest ? null : user.userId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/reject')
  reject(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrders.reject(tenantId, id);
  }

  /** For a purchase order parked PENDING_APPROVAL (four-eyes gate, see
   * PurchaseOrderService.approve): explicitly re-checks the approvals service and, once a
   * different staff member has decided it, lets it proceed (APPROVED) or marks it terminal
   * (REJECTED). No event bus wiring for this - a staff screen (or this same caller) calls it
   * again later to re-check. */
  @Roles('OWNER', 'ADMIN')
  @Post(':id/sync-approval-status')
  syncApprovalStatus(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrders.syncApprovalStatus(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Post(':id/goods-receipts')
  recordGoodsReceipt(
    @CurrentTenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateGoodsReceiptDto,
  ) {
    return this.purchaseOrders.recordGoodsReceipt(tenantId, id, user.userId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/invoice-match')
  invoiceMatch(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrders.invoiceMatch(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/close')
  close(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrders.close(tenantId, id);
  }
}
