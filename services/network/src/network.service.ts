import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError, conflict, notFound } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type {
  CancelDistrictDto,
  CreateBaySlotAssignmentDto,
  CreateDistrictDto,
  CreateRouteDto,
  CreateStopDto,
  CreateTerminalBayDto,
  ListBayAssignmentsQueryDto,
  ListDistrictsQueryDto,
  UpdateBaySlotAssignmentDto,
  UpdateDistrictDto,
  UpdateMarketplaceListingDto,
  UpdateRouteDto,
  UpdateStopDto,
  UpdateTerminalBayDto,
} from './network.dto.js';

@Injectable()
export class NetworkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  createStop(tenantId: string, dto: CreateStopDto) {
    return this.prisma.stop.create({ data: { tenantId, ...dto } });
  }

  listStops(tenantId: string) {
    return this.prisma.stop.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
  }

  async updateStop(tenantId: string, stopId: string, dto: UpdateStopDto) {
    const existing = await this.prisma.stop.findFirst({ where: { id: stopId, tenantId } });
    if (!existing) throw notFound('Stop');
    if (dto.imageFileId) await this.peers.confirmFileExists(dto.imageFileId);
    if (dto.districtId) {
      const district = await this.prisma.district.findFirst({ where: { id: dto.districtId, tenantId } });
      if (!district) throw notFound('District');
    }
    return this.prisma.stop.update({ where: { id: stopId }, data: dto });
  }

  async deleteStop(tenantId: string, stopId: string) {
    const existing = await this.prisma.stop.findFirst({ where: { id: stopId, tenantId } });
    if (!existing) throw notFound('Stop');
    const usedByRoute = await this.prisma.routeStop.findFirst({ where: { stopId } });
    if (usedByRoute) throw conflict('stop_in_use', 'This stop is used by one or more routes and cannot be deleted.');
    await this.prisma.stop.delete({ where: { id: stopId } });
    return { id: stopId };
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

  /**
   * Editing a route is safe even after trips exist against it: scheduling snapshots a route's
   * stops into its own TripStop rows at trip-creation time and never re-reads Route/RouteStop
   * live (see services/scheduling/prisma/schema.prisma's TripStop model) - only trips created
   * *after* this edit see the new name/sequence. `code` is immutable (used as a stable external
   * identifier) - create a new route instead of renaming a route's code.
   */
  async updateRoute(tenantId: string, routeId: string, dto: UpdateRouteDto) {
    const existing = await this.prisma.route.findFirst({ where: { id: routeId, tenantId } });
    if (!existing) throw notFound('Route');

    return this.prisma.$transaction(async (tx) => {
      if (dto.stops) {
        await tx.routeStop.deleteMany({ where: { routeId } });
        await tx.routeStop.createMany({
          data: dto.stops.map((stop, sequence) => ({
            routeId,
            stopId: stop.stopId,
            sequence,
            distanceFromOriginKm: stop.distanceFromOriginKm,
            offsetMinutes: stop.offsetMinutes,
          })),
        });
      }
      return tx.route.update({
        where: { id: routeId },
        data: dto.name ? { name: dto.name } : {},
        include: { stops: { include: { stop: true }, orderBy: { sequence: 'asc' } } },
      });
    });
  }

  /**
   * No cross-service check against scheduling's trips here (deleting a route a trip already
   * references does not corrupt that trip, per the snapshot note above, and reaching into
   * scheduling would mean editing a service outside this change's scope) - this only enforces
   * network's own local referential integrity via RouteStop's cascade.
   */
  async deleteRoute(tenantId: string, routeId: string) {
    const existing = await this.prisma.route.findFirst({ where: { id: routeId, tenantId } });
    if (!existing) throw notFound('Route');
    await this.prisma.route.delete({ where: { id: routeId } });
    return { id: routeId };
  }

  /**
   * Opt-in toggle only (PRD: an operator must be able to run privately without publishing
   * inventory to the marketplace). Flipping this to true is what makes a route's trips show up
   * cross-tenant in services/search's GET /search/marketplace-trips; the existing tenant-scoped
   * GET /search/trips never looks at this flag at all.
   */
  async updateMarketplaceListing(tenantId: string, routeId: string, dto: UpdateMarketplaceListingDto) {
    const existing = await this.prisma.route.findFirst({ where: { id: routeId, tenantId } });
    if (!existing) throw notFound('Route');
    return this.prisma.route.update({ where: { id: routeId }, data: { isMarketplaceListed: dto.isMarketplaceListed } });
  }

  /** Internal: routes where `fromStopId` precedes `toStopId` in sequence - what Search needs to find a trip between two places. */
  async findRoutesBetween(tenantId: string, fromStopId: string, toStopId: string) {
    const routes = await this.prisma.route.findMany({
      where: { tenantId, stops: { some: { stopId: fromStopId } } },
      include: { stops: { orderBy: { sequence: 'asc' } } },
    });
    return routes
      .filter((route) => {
        const from = route.stops.find((s) => s.stopId === fromStopId);
        const to = route.stops.find((s) => s.stopId === toStopId);
        return !!from && !!to && from.sequence < to.sequence;
      })
      .map((route) => ({
        id: route.id,
        tenantId: route.tenantId,
        name: route.name,
        stops: route.stops.map((s) => ({
          stopId: s.stopId,
          sequence: s.sequence,
          distanceFromOriginKm: s.distanceFromOriginKm,
          offsetMinutes: s.offsetMinutes,
        })),
      }));
  }

  /**
   * Internal, cross-tenant: routes where `fromStopId` precedes `toStopId` in sequence, filtered
   * to `isMarketplaceListed=true`, across every tenant - deliberately NOT scoped by tenantId
   * (unlike `findRoutesBetween` above). Feeds scheduling's cross-tenant marketplace trips
   * endpoint, which in turn feeds services/search's GET /search/marketplace-trips. Only routes
   * an operator has explicitly opted in to publish are ever returned here.
   */
  async findMarketplaceRoutesBetween(fromStopId: string, toStopId: string) {
    const routes = await this.prisma.route.findMany({
      where: { isMarketplaceListed: true, stops: { some: { stopId: fromStopId } } },
      include: { stops: { orderBy: { sequence: 'asc' } } },
    });
    return routes
      .filter((route) => {
        const from = route.stops.find((s) => s.stopId === fromStopId);
        const to = route.stops.find((s) => s.stopId === toStopId);
        return !!from && !!to && from.sequence < to.sequence;
      })
      .map((route) => ({
        id: route.id,
        tenantId: route.tenantId,
        name: route.name,
        stops: route.stops.map((s) => ({
          stopId: s.stopId,
          sequence: s.sequence,
          distanceFromOriginKm: s.distanceFromOriginKm,
          offsetMinutes: s.offsetMinutes,
        })),
      }));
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

  // --- Districts ------------------------------------------------------
  // Geographic/administrative grouping of Stops within a tenant. `status`
  // (ACTIVE/SUSPENDED) is a network-level service-disruption flag only - it
  // does not cascade into other services' trips/bookings (separate DBs).

  createDistrict(tenantId: string, dto: CreateDistrictDto) {
    return this.prisma.district.create({ data: { tenantId, ...dto } });
  }

  listDistricts(tenantId: string, query: ListDistrictsQueryDto) {
    return this.prisma.district.findMany({
      where: {
        tenantId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.q
          ? {
              OR: [
                { name: { contains: query.q, mode: 'insensitive' as const } },
                { description: { contains: query.q, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      },
      orderBy: { name: 'asc' },
    });
  }

  async getDistrict(tenantId: string, districtId: string) {
    const district = await this.prisma.district.findFirst({
      where: { id: districtId, tenantId },
      include: { stops: { orderBy: { name: 'asc' } } },
    });
    if (!district) throw notFound('District');
    return district;
  }

  async updateDistrict(tenantId: string, districtId: string, dto: UpdateDistrictDto) {
    const existing = await this.prisma.district.findFirst({ where: { id: districtId, tenantId } });
    if (!existing) throw notFound('District');
    return this.prisma.district.update({ where: { id: districtId }, data: dto });
  }

  async deleteDistrict(tenantId: string, districtId: string) {
    const existing = await this.prisma.district.findFirst({ where: { id: districtId, tenantId } });
    if (!existing) throw notFound('District');
    await this.prisma.stop.updateMany({ where: { districtId }, data: { districtId: null } });
    await this.prisma.district.delete({ where: { id: districtId } });
    return { id: districtId };
  }

  /** District-wide service disruption (e.g. flooding, closed road) - flips status to SUSPENDED. */
  async cancelDistrict(tenantId: string, districtId: string, dto: CancelDistrictDto) {
    const existing = await this.prisma.district.findFirst({ where: { id: districtId, tenantId } });
    if (!existing) throw notFound('District');
    if (existing.status === 'SUSPENDED') throw conflict('district_already_suspended', 'This district is already suspended.');
    return this.prisma.district.update({
      where: { id: districtId },
      data: { status: 'SUSPENDED', cancelledAt: new Date(), cancelReason: dto.reason, reactivatedAt: null },
    });
  }

  /** Lifts a district-wide suspension, recording when it was reactivated. */
  async reactivateDistrict(tenantId: string, districtId: string) {
    const existing = await this.prisma.district.findFirst({ where: { id: districtId, tenantId } });
    if (!existing) throw notFound('District');
    if (existing.status === 'ACTIVE') throw conflict('district_not_suspended', 'This district is not currently suspended.');
    return this.prisma.district.update({
      where: { id: districtId },
      data: { status: 'ACTIVE', reactivatedAt: new Date() },
    });
  }

  // --- Terminal bays & slot assignments -------------------------------
  // Bays are modeled as children of Stop (the existing terminal/station
  // concept - see schema comment on TerminalBay). Slot-conflict checking is
  // plain overlap detection on [startAt, endAt), no cross-service lookups.

  async createTerminalBay(tenantId: string, dto: CreateTerminalBayDto) {
    const station = await this.prisma.stop.findFirst({ where: { id: dto.stationId, tenantId } });
    if (!station) throw notFound('Station');
    return this.prisma.terminalBay.create({
      data: { tenantId, stationId: dto.stationId, label: dto.label, isActive: dto.isActive ?? true },
    });
  }

  listTerminalBays(tenantId: string, stationId?: string) {
    return this.prisma.terminalBay.findMany({
      where: { tenantId, ...(stationId ? { stationId } : {}) },
      orderBy: { label: 'asc' },
    });
  }

  async getTerminalBay(tenantId: string, bayId: string) {
    const bay = await this.prisma.terminalBay.findFirst({ where: { id: bayId, tenantId } });
    if (!bay) throw notFound('Terminal bay');
    return bay;
  }

  async updateTerminalBay(tenantId: string, bayId: string, dto: UpdateTerminalBayDto) {
    const existing = await this.prisma.terminalBay.findFirst({ where: { id: bayId, tenantId } });
    if (!existing) throw notFound('Terminal bay');
    return this.prisma.terminalBay.update({ where: { id: bayId }, data: dto });
  }

  async deleteTerminalBay(tenantId: string, bayId: string) {
    const existing = await this.prisma.terminalBay.findFirst({ where: { id: bayId, tenantId } });
    if (!existing) throw notFound('Terminal bay');
    const activeAssignment = await this.prisma.baySlotAssignment.findFirst({
      where: { bayId, status: { notIn: ['CANCELLED', 'COMPLETED'] } },
    });
    if (activeAssignment) {
      throw conflict('bay_in_use', 'This bay has active or scheduled assignments and cannot be deleted.');
    }
    await this.prisma.terminalBay.delete({ where: { id: bayId } });
    return { id: bayId };
  }

  /**
   * Plain slot-conflict detection: two assignments on the same bay conflict if their
   * [startAt, endAt) windows overlap and neither assignment being compared against is
   * CANCELLED/COMPLETED (a cancelled or finished slot no longer occupies the bay). No override -
   * the caller must pick a different bay or time.
   */
  private async findOverlappingAssignment(
    bayId: string,
    startAt: Date,
    endAt: Date,
    excludeAssignmentId?: string,
  ) {
    return this.prisma.baySlotAssignment.findFirst({
      where: {
        bayId,
        ...(excludeAssignmentId ? { id: { not: excludeAssignmentId } } : {}),
        status: { notIn: ['CANCELLED', 'COMPLETED'] },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
    });
  }

  async createBaySlotAssignment(tenantId: string, bayId: string, dto: CreateBaySlotAssignmentDto) {
    const bay = await this.prisma.terminalBay.findFirst({ where: { id: bayId, tenantId } });
    if (!bay) throw notFound('Terminal bay');

    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    if (!(startAt < endAt)) throw conflict('invalid_window', 'startAt must be before endAt.');

    const conflicting = await this.findOverlappingAssignment(bayId, startAt, endAt);
    if (conflicting) {
      throw new AppError(
        HttpStatus.CONFLICT,
        'bay_slot_conflict',
        'This bay already has an overlapping assignment in that time window.',
        { conflictingAssignment: conflicting },
      );
    }

    return this.prisma.baySlotAssignment.create({
      data: { bayId, tripId: dto.tripId ?? null, startAt, endAt },
    });
  }

  async listBaySlotAssignments(tenantId: string, bayId: string, query: ListBayAssignmentsQueryDto) {
    const bay = await this.prisma.terminalBay.findFirst({ where: { id: bayId, tenantId } });
    if (!bay) throw notFound('Terminal bay');

    let dateFilter = {};
    if (query.date) {
      const dayStart = new Date(`${query.date.slice(0, 10)}T00:00:00.000Z`);
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
      // Overlap with the requested calendar day, same semantics as the slot-conflict check.
      dateFilter = { startAt: { lt: dayEnd }, endAt: { gt: dayStart } };
    }

    return this.prisma.baySlotAssignment.findMany({
      where: { bayId, ...dateFilter },
      orderBy: { startAt: 'asc' },
    });
  }

  async updateBaySlotAssignment(tenantId: string, assignmentId: string, dto: UpdateBaySlotAssignmentDto) {
    const existing = await this.prisma.baySlotAssignment.findFirst({
      where: { id: assignmentId, bay: { tenantId } },
    });
    if (!existing) throw notFound('Bay slot assignment');

    const startAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;
    if (!(startAt < endAt)) throw conflict('invalid_window', 'startAt must be before endAt.');

    if (dto.startAt || dto.endAt) {
      const conflicting = await this.findOverlappingAssignment(existing.bayId, startAt, endAt, assignmentId);
      if (conflicting) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'bay_slot_conflict',
          'This bay already has an overlapping assignment in that time window.',
          { conflictingAssignment: conflicting },
        );
      }
    }

    return this.prisma.baySlotAssignment.update({
      where: { id: assignmentId },
      data: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.startAt ? { startAt } : {}),
        ...(dto.endAt ? { endAt } : {}),
      },
    });
  }
}
