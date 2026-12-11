import { Injectable } from '@nestjs/common';
import type { AuthUser } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateNoShowReportDto, NoShowReportedByValue } from './no-show.dto.js';

export interface NoShowListFilters {
  tripId?: string;
  reportedBy?: NoShowReportedByValue;
  from?: Date;
  to?: Date;
}

@Injectable()
export class NoShowService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * reportedBy is never taken from the request body - it's derived from the
   * caller (a guest/passenger token reports CUSTOMER, a staff token reports
   * OPERATOR), the same trust boundary as reporterType on guest tickets.
   * tenantId comes from the verified token, same as every other tenant-scoped
   * write in this service; trip/bookingId are recorded as given (this service
   * is standalone and doesn't call out to booking/scheduling to verify them).
   */
  createReport(tenantId: string, user: AuthUser, dto: CreateNoShowReportDto) {
    const reportedBy: NoShowReportedByValue = user.isGuest ? 'CUSTOMER' : 'OPERATOR';
    return this.prisma.noShowReport.create({
      data: {
        tenantId,
        tripId: dto.tripId,
        bookingId: dto.bookingId,
        reportedBy,
        reportedByUserId: user.isGuest ? null : user.userId,
        reason: dto.reason,
      },
    });
  }

  list(tenantId: string, filters: NoShowListFilters) {
    return this.prisma.noShowReport.findMany({
      where: {
        tenantId,
        tripId: filters.tripId,
        reportedBy: filters.reportedBy,
        createdAt: filters.from || filters.to ? { gte: filters.from, lte: filters.to } : undefined,
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
