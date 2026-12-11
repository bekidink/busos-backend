import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import type { CreateMaintenanceWindowDto, UpdateMaintenanceWindowDto } from './maintenance-window.dto.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class MaintenanceWindowService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateMaintenanceWindowDto) {
    return this.prisma.maintenanceWindow.create({
      data: {
        title: dto.title,
        description: dto.description,
        scheduledStart: new Date(dto.scheduledStart),
        scheduledEnd: new Date(dto.scheduledEnd),
        affectedComponentIds: dto.affectedComponentIds ?? [],
      },
    });
  }

  listAll() {
    return this.prisma.maintenanceWindow.findMany({ orderBy: { scheduledStart: 'asc' } });
  }

  /** Feeds /status-page/overview: anything not yet completed/cancelled. */
  listActiveOrUpcoming() {
    return this.prisma.maintenanceWindow.findMany({
      where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] } },
      orderBy: { scheduledStart: 'asc' },
    });
  }

  async update(id: string, dto: UpdateMaintenanceWindowDto) {
    const found = await this.prisma.maintenanceWindow.findUnique({ where: { id } });
    if (!found) throw notFound('Maintenance window');
    return this.prisma.maintenanceWindow.update({
      where: { id },
      data: {
        title: dto.title,
        description: dto.description,
        scheduledStart: dto.scheduledStart ? new Date(dto.scheduledStart) : undefined,
        scheduledEnd: dto.scheduledEnd ? new Date(dto.scheduledEnd) : undefined,
        affectedComponentIds: dto.affectedComponentIds,
        status: dto.status,
      },
    });
  }
}
