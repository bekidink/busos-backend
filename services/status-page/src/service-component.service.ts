import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { ComponentHealthService } from './component-health.service.js';
import type { CreateServiceComponentDto, UpdateServiceComponentDto } from './service-component.dto.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class ServiceComponentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly health: ComponentHealthService,
  ) {}

  /** The public GET /status-page/components surface: publicly-listed components only,
   * joined with their current live health. */
  async listPublic() {
    const components = await this.prisma.serviceComponent.findMany({
      where: { isPubliclyListed: true },
      orderBy: { displayOrder: 'asc' },
    });
    const healthByKey = await this.health.checkMany(components.map((c) => c.internalServiceKey));
    return components.map((c) => ({ ...c, status: healthByKey[c.internalServiceKey] ?? 'down' }));
  }

  /** Full listing (public and internal-only), for staff management - no live health join,
   * since the admin screen manages labels/ordering/visibility, not live status. */
  listAll() {
    return this.prisma.serviceComponent.findMany({ orderBy: { displayOrder: 'asc' } });
  }

  create(dto: CreateServiceComponentDto) {
    return this.prisma.serviceComponent.create({
      data: {
        name: dto.name,
        internalServiceKey: dto.internalServiceKey,
        displayOrder: dto.displayOrder ?? 0,
        isPubliclyListed: dto.isPubliclyListed ?? true,
      },
    });
  }

  async update(id: string, dto: UpdateServiceComponentDto) {
    await this.ensureExists(id);
    return this.prisma.serviceComponent.update({ where: { id }, data: dto });
  }

  private async ensureExists(id: string) {
    const found = await this.prisma.serviceComponent.findUnique({ where: { id } });
    if (!found) throw notFound('Service component');
    return found;
  }
}
