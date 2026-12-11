import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateSupplierDto, UpdateSupplierDto } from './supplier.dto.js';

@Injectable()
export class SupplierService {
  constructor(private readonly prisma: PrismaService) {}

  create(tenantId: string, dto: CreateSupplierDto) {
    return this.prisma.supplier.create({
      data: {
        tenantId,
        name: dto.name,
        contactEmail: dto.contactEmail,
        contactPhone: dto.contactPhone,
      },
    });
  }

  list(tenantId: string, filters: { status?: 'ACTIVE' | 'SUSPENDED' }) {
    return this.prisma.supplier.findMany({
      where: { tenantId, status: filters.status },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getSupplier(tenantId: string, supplierId: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id: supplierId, tenantId } });
    if (!supplier) throw notFound('Supplier');
    return supplier;
  }

  async update(tenantId: string, supplierId: string, dto: UpdateSupplierDto) {
    const supplier = await this.getSupplier(tenantId, supplierId);
    return this.prisma.supplier.update({
      where: { id: supplier.id },
      data: {
        name: dto.name ?? supplier.name,
        contactEmail: dto.contactEmail ?? supplier.contactEmail,
        contactPhone: dto.contactPhone ?? supplier.contactPhone,
        status: dto.status ?? supplier.status,
      },
    });
  }
}
