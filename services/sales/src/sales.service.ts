import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type { CreateAgentDto, CreateBrokerDto } from './sales.dto.js';

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  createBroker(tenantId: string, dto: CreateBrokerDto) {
    return this.prisma.broker.create({ data: { tenantId, ...dto } });
  }

  listBrokers(tenantId: string, filters: { active?: boolean }) {
    return this.prisma.broker.findMany({ where: { tenantId, active: filters.active }, orderBy: { name: 'asc' } });
  }

  async setBrokerActive(tenantId: string, brokerId: string, active: boolean) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');
    return this.prisma.broker.update({ where: { id: brokerId }, data: { active } });
  }

  async getBrokerLedger(tenantId: string, brokerId: string, filters: { from?: string; to?: string }) {
    const broker = await this.prisma.broker.findFirst({ where: { id: brokerId, tenantId } });
    if (!broker) throw notFound('Broker');

    const bookings = await this.peers.listConfirmedBookingsFor(tenantId, { brokerId, ...filters });
    const totalSalesCents = bookings.reduce((sum, b) => sum + b.totalAmountCents, 0);
    const commissionCents = Math.round((totalSalesCents * broker.commissionBps) / 10_000);
    return { brokerId, bookingCount: bookings.length, totalSalesCents, commissionBps: broker.commissionBps, commissionCents, bookings };
  }

  createAgent(tenantId: string, dto: CreateAgentDto) {
    return this.prisma.agent.create({ data: { tenantId, ...dto } });
  }

  listAgents(tenantId: string, filters: { active?: boolean }) {
    return this.prisma.agent.findMany({ where: { tenantId, active: filters.active }, orderBy: { name: 'asc' } });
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
}
