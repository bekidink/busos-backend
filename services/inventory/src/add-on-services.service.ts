import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateAddOnSelectionDto, CreateAddOnServiceDto, UpdateAddOnServiceDto } from './add-on-services.dto.js';

/**
 * Ancillary, sellable add-ons a tenant offers alongside a ticket (meals,
 * extra baggage allowance, lounge access, etc). Catalog CRUD plus a
 * booking-time selection record that snapshots the price at the moment it's
 * chosen, so a later catalog price change never alters an already-made
 * selection.
 *
 * This is a manual/direct-creation endpoint for selections in this pass -
 * Booking doesn't yet call `createSelection` automatically at checkout time.
 * Wiring that in (Booking calling this service the way it already calls
 * Inventory for seat holds) is the integration point left out of scope here.
 */
@Injectable()
export class AddOnServicesService {
  constructor(private readonly prisma: PrismaService) {}

  createAddOnService(tenantId: string, dto: CreateAddOnServiceDto) {
    return this.prisma.addOnService.create({
      data: {
        tenantId,
        name: dto.name,
        description: dto.description,
        category: dto.category,
        priceCents: dto.priceCents,
        routeId: dto.routeId,
      },
    });
  }

  listAddOnServices(tenantId: string, category?: string, active?: string) {
    return this.prisma.addOnService.findMany({
      where: {
        tenantId,
        ...(category ? { category: category as never } : {}),
        ...(active !== undefined ? { active: active === 'true' } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getAddOnService(tenantId: string, addOnServiceId: string) {
    const addOn = await this.prisma.addOnService.findFirst({ where: { id: addOnServiceId, tenantId } });
    if (!addOn) throw notFound('Add-on service');
    return addOn;
  }

  async updateAddOnService(tenantId: string, addOnServiceId: string, dto: UpdateAddOnServiceDto) {
    const existing = await this.prisma.addOnService.findFirst({ where: { id: addOnServiceId, tenantId } });
    if (!existing) throw notFound('Add-on service');
    return this.prisma.addOnService.update({
      where: { id: addOnServiceId },
      data: {
        name: dto.name,
        description: dto.description,
        category: dto.category,
        priceCents: dto.priceCents,
        active: dto.active,
      },
    });
  }

  async deleteAddOnService(tenantId: string, addOnServiceId: string) {
    const existing = await this.prisma.addOnService.findFirst({ where: { id: addOnServiceId, tenantId } });
    if (!existing) throw notFound('Add-on service');
    await this.prisma.addOnService.delete({ where: { id: addOnServiceId } });
    return { id: addOnServiceId, deleted: true };
  }

  /** Snapshots the catalog price into the selection at the moment it's chosen. */
  async createSelection(tenantId: string, addOnServiceId: string, dto: CreateAddOnSelectionDto) {
    const addOn = await this.prisma.addOnService.findFirst({ where: { id: addOnServiceId, tenantId } });
    if (!addOn) throw notFound('Add-on service');
    if (!addOn.active) throw badRequest('add_on_inactive', 'This add-on service is not currently active.');

    return this.prisma.addOnSelection.create({
      data: {
        tenantId,
        bookingId: dto.bookingId,
        addOnServiceId,
        quantity: dto.quantity ?? 1,
        unitPriceCentsAtSelection: addOn.priceCents,
      },
    });
  }

  listSelectionsForBooking(tenantId: string, bookingId: string) {
    return this.prisma.addOnSelection.findMany({
      where: { tenantId, bookingId },
      include: { addOnService: true },
      orderBy: { createdAt: 'asc' },
    });
  }
}
