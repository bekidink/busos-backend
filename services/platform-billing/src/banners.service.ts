import { Injectable } from '@nestjs/common';
import { notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateBannerDto, UpdateBannerDto } from './banners.dto.js';

@Injectable()
export class BannersService {
  constructor(private readonly prisma: PrismaService) {}

  // ---- CRUD (platform-admin only) ----

  createBanner(dto: CreateBannerDto) {
    return this.prisma.banner.create({ data: dto });
  }

  listBanners() {
    return this.prisma.banner.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async getBanner(bannerId: string) {
    const banner = await this.prisma.banner.findUnique({ where: { id: bannerId } });
    if (!banner) throw notFound('Banner');
    return banner;
  }

  async updateBanner(bannerId: string, dto: UpdateBannerDto) {
    await this.getBanner(bannerId);
    return this.prisma.banner.update({ where: { id: bannerId }, data: dto });
  }

  async deleteBanner(bannerId: string) {
    await this.getBanner(bannerId);
    await this.prisma.banner.delete({ where: { id: bannerId } });
    return { id: bannerId };
  }

  // ---- Read for any authenticated user ----

  listActiveBanners(audience: 'PLATFORM' | 'TENANT') {
    const now = new Date();
    return this.prisma.banner.findMany({
      where: {
        audience,
        active: true,
        AND: [
          { OR: [{ startAt: null }, { startAt: { lte: now } }] },
          { OR: [{ endAt: null }, { endAt: { gte: now } }] },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
