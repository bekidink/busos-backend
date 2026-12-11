import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import type { CreateReportDefinitionDto } from './report-definition.dto.js';
import type { Prisma } from './generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';
import { ReportsService } from './reports.service.js';

@Injectable()
export class ReportDefinitionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportsService,
  ) {}

  create(tenantId: string, userId: string, dto: CreateReportDefinitionDto) {
    return this.prisma.reportDefinition.create({
      data: {
        tenantId,
        name: dto.name,
        reportType: dto.reportType,
        parameters: (dto.parameters ?? {}) as Prisma.InputJsonValue,
        createdByUserId: userId,
      },
    });
  }

  list(tenantId: string) {
    return this.prisma.reportDefinition.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' } });
  }

  async findOne(tenantId: string, id: string) {
    const def = await this.prisma.reportDefinition.findFirst({ where: { id, tenantId } });
    if (!def) throw notFound('Report definition');
    return def;
  }

  async remove(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    await this.prisma.reportDefinition.delete({ where: { id } });
    return { success: true };
  }

  /** `POST /analytics/report-definitions/:id/run` - executes the saved definition's
   * reportType+parameters against the matching report right now, synchronously. Proves the
   * saved definition round-trips correctly. Deliberately NOT a scheduler: a real cron/scheduled
   * run (e.g. "email this every Monday") is explicitly out of scope for this task and left as a
   * follow-up - this just re-runs it on demand. */
  async run(tenantId: string, id: string) {
    const def = await this.findOne(tenantId, id);
    return this.reports.run(tenantId, def.reportType, def.parameters as Record<string, unknown>);
  }
}
