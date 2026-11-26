import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateBrokerDto } from './scheduling.dto.js';

@Injectable()
export class BrokerService {
  constructor(private readonly prisma: PrismaService) {}

  createBroker(tenantId: string, dto: CreateBrokerDto) {
    return this.prisma.broker.create({ data: { tenantId, ...dto } });
  }

  listBrokers(tenantId: string, filters: { active?: boolean }) {
    return this.prisma.broker.findMany({ where: { tenantId, active: filters.active }, orderBy: { name: 'asc' } });
  }

  async deactivateBroker(tenantId: string, brokerId: string) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');
    return this.prisma.broker.update({ where: { id: brokerId }, data: { active: false } });
  }

  async reactivateBroker(tenantId: string, brokerId: string) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');
    return this.prisma.broker.update({ where: { id: brokerId }, data: { active: true } });
  }

  /** The commission a broker has earned on their CONFIRMED bookings in a period — for partner-network payouts. */
  async getBrokerLedger(tenantId: string, brokerId: string, filters: { from?: string; to?: string }) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');

    const bookings = await this.prisma.booking.findMany({
      where: {
        tenantId,
        brokerId,
        status: 'CONFIRMED',
        ...(filters.from || filters.to
          ? { createdAt: { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) } }
          : {}),
      },
      select: { id: true, pnr: true, totalAmountCents: true, createdAt: true },
    });

    const totalSalesCents = bookings.reduce((sum, b) => sum + b.totalAmountCents, 0);
    const commissionCents = Math.round((totalSalesCents * broker.commissionBps) / 10_000);

    return { brokerId, bookingCount: bookings.length, totalSalesCents, commissionBps: broker.commissionBps, commissionCents, bookings };
  }
}
