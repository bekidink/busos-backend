import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service.js';
import type { CreateCallLogDto } from './call-log.dto.js';

@Injectable()
export class CallLogService {
  constructor(private readonly prisma: PrismaService) {}

  create(tenantId: string, staffUserId: string, dto: CreateCallLogDto) {
    return this.prisma.callLog.create({
      data: {
        tenantId,
        staffUserId,
        customerContact: dto.customerContact,
        direction: dto.direction,
        summary: dto.summary,
        relatedTicketId: dto.relatedTicketId,
      },
    });
  }

  list(tenantId: string, filters: { customerContact?: string; relatedTicketId?: string }) {
    return this.prisma.callLog.findMany({
      where: {
        tenantId,
        customerContact: filters.customerContact ? { contains: filters.customerContact } : undefined,
        relatedTicketId: filters.relatedTicketId,
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
