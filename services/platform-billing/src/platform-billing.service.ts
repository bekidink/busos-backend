import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateTenantInvoiceDto } from './platform-billing.dto.js';

@Injectable()
export class PlatformBillingService {
  constructor(private readonly prisma: PrismaService) {}

  createTenantInvoice(tenantId: string, dto: CreateTenantInvoiceDto) {
    return this.prisma.tenantInvoice.create({
      data: { tenantId, periodStart: new Date(dto.periodStart), periodEnd: new Date(dto.periodEnd), amountCents: dto.amountCents },
    });
  }

  listTenantInvoices(tenantId: string) {
    return this.prisma.tenantInvoice.findMany({ where: { tenantId }, orderBy: { periodStart: 'desc' } });
  }

  async markInvoicePaid(tenantId: string, invoiceId: string) {
    const invoice = await this.prisma.tenantInvoice.findFirst({ where: { id: invoiceId, tenantId } });
    if (!invoice) throw notFound('Invoice');
    return this.prisma.tenantInvoice.update({ where: { id: invoiceId }, data: { status: 'PAID', paidAt: new Date() } });
  }
}
