import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service.js';
import type { CreateRouteDto, CreateStopDto } from './network.dto.js';

@Injectable()
export class NetworkService {
  constructor(private readonly prisma: PrismaService) {}

  createStop(tenantId: string, dto: CreateStopDto) {
    return this.prisma.stop.create({ data: { tenantId, ...dto } });
  }

  listStops(tenantId: string) {
    return this.prisma.stop.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
  }

  createRoute(tenantId: string, dto: CreateRouteDto) {
    return this.prisma.route.create({
      data: {
        tenantId,
        name: dto.name,
        code: dto.code,
        stops: {
          create: dto.stops.map((stop, sequence) => ({
            stopId: stop.stopId,
            sequence,
            distanceFromOriginKm: stop.distanceFromOriginKm,
            offsetMinutes: stop.offsetMinutes,
          })),
        },
      },
      include: { stops: { include: { stop: true }, orderBy: { sequence: 'asc' } } },
    });
  }

  listRoutes(tenantId: string) {
    return this.prisma.route.findMany({
      where: { tenantId },
      include: { stops: { include: { stop: true }, orderBy: { sequence: 'asc' } } },
    });
  }

  getRoute(tenantId: string, routeId: string) {
    return this.prisma.route.findFirst({
      where: { id: routeId, tenantId },
      include: { stops: { include: { stop: true }, orderBy: { sequence: 'asc' } } },
    });
  }

  /** Internal, read-only shape for scheduling to snapshot at trip-creation time. */
  async getRouteForScheduling(tenantId: string, routeId: string) {
    const route = await this.prisma.route.findFirst({
      where: { id: routeId, tenantId },
      include: { stops: { orderBy: { sequence: 'asc' } } },
    });
    if (!route) return null;
    return {
      id: route.id,
      tenantId: route.tenantId,
      stops: route.stops.map((s) => ({
        stopId: s.stopId,
        sequence: s.sequence,
        distanceFromOriginKm: s.distanceFromOriginKm,
        offsetMinutes: s.offsetMinutes,
      })),
    };
  }
}
