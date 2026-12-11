import { Injectable } from '@nestjs/common';
import { notFound, type AuthUser } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { ClaimLostPropertyDto, CreateLostPropertyReportDto, LostPropertyStatusValue } from './lost-property.dto.js';

@Injectable()
export class LostPropertyService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Guest-reportable, same trust boundary as the guest ticket/no-show
   * endpoints: reporterType is derived from the caller, never taken from the
   * body - a guest (passenger) token reports CUSTOMER, a staff token STAFF.
   */
  create(tenantId: string, user: AuthUser, dto: CreateLostPropertyReportDto) {
    return this.prisma.lostPropertyReport.create({
      data: {
        tenantId,
        tripId: dto.tripId,
        description: dto.description,
        foundLocation: dto.foundLocation,
        reporterType: user.isGuest ? 'CUSTOMER' : 'STAFF',
        reportedByUserId: user.isGuest ? null : user.userId,
      },
    });
  }

  list(tenantId: string, filters: { status?: LostPropertyStatusValue }) {
    return this.prisma.lostPropertyReport.findMany({
      where: { tenantId, status: filters.status },
      orderBy: { createdAt: 'desc' },
    });
  }

  async claim(tenantId: string, id: string, dto: ClaimLostPropertyDto) {
    const report = await this.prisma.lostPropertyReport.findFirst({ where: { id, tenantId } });
    if (!report) throw notFound('Lost property report');
    return this.prisma.lostPropertyReport.update({
      where: { id },
      data: { status: 'CLAIMED', claimedByContact: dto.claimedByContact, claimedAt: new Date() },
    });
  }

  async dispose(tenantId: string, id: string) {
    const report = await this.prisma.lostPropertyReport.findFirst({ where: { id, tenantId } });
    if (!report) throw notFound('Lost property report');
    return this.prisma.lostPropertyReport.update({ where: { id }, data: { status: 'DISPOSED' } });
  }
}
