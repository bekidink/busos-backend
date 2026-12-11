import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CheckInBaggageDto } from './baggage.dto.js';

type BaggageStatus = 'CHECKED_IN' | 'LOADED' | 'UNLOADED' | 'CLAIMED' | 'LOST';

// Sequential forward flow (CHECKED_IN -> LOADED -> UNLOADED -> CLAIMED), plus a LOST
// escape hatch from any non-terminal, non-CLAIMED state. CLAIMED and LOST are terminal.
const TRANSITIONS: Record<BaggageStatus, BaggageStatus[]> = {
  CHECKED_IN: ['LOADED', 'LOST'],
  LOADED: ['UNLOADED', 'LOST'],
  UNLOADED: ['CLAIMED', 'LOST'],
  CLAIMED: [],
  LOST: [],
};

function tagNumber() {
  return `BAG-${randomBytes(3).toString('hex').toUpperCase()}`;
}

@Injectable()
export class BaggageService {
  constructor(private readonly prisma: PrismaService) {}

  async checkIn(tenantId: string, checkedInByUserId: string | undefined, dto: CheckInBaggageDto) {
    return this.prisma.baggage.create({
      data: {
        tenantId,
        bookingId: dto.bookingId,
        tripId: dto.tripId,
        tagNumber: tagNumber(),
        weightKg: dto.weightKg,
        checkedInByUserId,
      },
    });
  }

  list(
    tenantId: string,
    filters: { bookingId?: string; tripId?: string; status?: BaggageStatus; tagNumber?: string },
  ) {
    return this.prisma.baggage.findMany({
      where: {
        tenantId,
        bookingId: filters.bookingId,
        tripId: filters.tripId,
        status: filters.status,
        tagNumber: filters.tagNumber,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getBaggage(tenantId: string, baggageId: string) {
    const bag = await this.prisma.baggage.findFirst({ where: { id: baggageId, tenantId } });
    if (!bag) throw notFound('Baggage');
    return bag;
  }

  async getByTag(tenantId: string, tagNumber: string) {
    const bag = await this.prisma.baggage.findFirst({ where: { tenantId, tagNumber } });
    if (!bag) throw notFound('Baggage');
    return bag;
  }

  async updateStatus(tenantId: string, baggageId: string, status: BaggageStatus) {
    const bag = await this.prisma.baggage.findFirst({ where: { id: baggageId, tenantId } });
    if (!bag) throw notFound('Baggage');
    if (!TRANSITIONS[bag.status as BaggageStatus]?.includes(status)) {
      throw badRequest('invalid_transition', `Cannot move a bag from ${bag.status} to ${status}.`);
    }
    return this.prisma.baggage.update({
      where: { id: baggageId },
      data: { status, statusUpdatedAt: new Date() },
    });
  }
}
