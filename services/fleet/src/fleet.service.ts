import { Injectable } from '@nestjs/common';
import { badRequest } from '@busos/common';

import { PrismaService } from './prisma.service.js';
import type { CreateCrewMemberDto, CreateDocumentDto, CreateSeatMapDto, CreateVehicleDto } from './fleet.dto.js';

@Injectable()
export class FleetService {
  constructor(private readonly prisma: PrismaService) {}

  async createSeatMap(tenantId: string, dto: CreateSeatMapDto) {
    const seatCount = dto.rows * dto.columns;
    const seats: { seatNumber: string; rowIndex: number; colIndex: number }[] = [];
    let seatNumber = 0;
    for (let row = 0; row < dto.rows; row++) {
      for (let col = 0; col < dto.columns; col++) {
        seatNumber += 1;
        seats.push({ seatNumber: String(seatNumber), rowIndex: row, colIndex: col });
      }
    }

    return this.prisma.seatMap.create({
      data: { tenantId, name: dto.name, rows: dto.rows, columns: dto.columns, seatCount, seats: { create: seats } },
      include: { seats: true },
    });
  }

  listSeatMaps(tenantId: string) {
    return this.prisma.seatMap.findMany({ where: { tenantId }, include: { seats: true } });
  }

  createVehicle(tenantId: string, dto: CreateVehicleDto) {
    return this.prisma.vehicle.create({
      data: { tenantId, plateNumber: dto.plateNumber, capacity: dto.capacity, seatMapId: dto.seatMapId },
    });
  }

  listVehicles(tenantId: string) {
    return this.prisma.vehicle.findMany({ where: { tenantId }, include: { seatMap: true, documents: true } });
  }

  createCrewMember(tenantId: string, dto: CreateCrewMemberDto) {
    return this.prisma.crewMember.create({ data: { tenantId, ...dto } });
  }

  listCrewMembers(tenantId: string) {
    return this.prisma.crewMember.findMany({ where: { tenantId }, include: { documents: true } });
  }

  createDocument(tenantId: string, dto: CreateDocumentDto) {
    if (!dto.vehicleId && !dto.crewMemberId) {
      throw badRequest('target_required', 'A document must be attached to a vehicleId or a crewMemberId.');
    }
    return this.prisma.vehicleDocument.create({
      data: {
        tenantId,
        vehicleId: dto.vehicleId,
        crewMemberId: dto.crewMemberId,
        type: dto.type,
        documentNumber: dto.documentNumber,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
        expiresAt: new Date(dto.expiresAt),
      },
    });
  }

  /** Documents expiring within `withinDays` (default 30) — surfaced to dispatchers before trip assignment. */
  listExpiringDocuments(tenantId: string, withinDays = 30) {
    const threshold = new Date(Date.now() + withinDays * 86_400_000);
    return this.prisma.vehicleDocument.findMany({
      where: { tenantId, expiresAt: { lte: threshold } },
      include: { vehicle: true, crewMember: true },
      orderBy: { expiresAt: 'asc' },
    });
  }

  /** Document types whose expiry blocks assignment (PRD 6.4.3, SC-1, SC-3). */
  private async expiredBlockingDocumentTypes(where: { vehicleId?: string; crewMemberId?: string }) {
    const docs = await this.prisma.vehicleDocument.findMany({
      where: { ...where, expiresAt: { lt: new Date() } },
      select: { type: true },
    });
    return [...new Set(docs.map((d) => d.type))];
  }

  /** Internal, read-only lookup for scheduling to validate a crew assignment. */
  async getCrewMemberForScheduling(tenantId: string, crewMemberId: string) {
    const crew = await this.prisma.crewMember.findFirst({ where: { id: crewMemberId, tenantId } });
    if (!crew) return null;
    const expiredDocumentTypes = await this.expiredBlockingDocumentTypes({ crewMemberId });
    return {
      id: crew.id,
      tenantId: crew.tenantId,
      fullName: crew.fullName,
      role: crew.role,
      status: crew.status,
      hasBlockingExpiredDocuments: expiredDocumentTypes.length > 0,
      expiredDocumentTypes,
    };
  }

  /** Internal, read-only shape for scheduling to snapshot at trip-creation time. */
  async getVehicleForScheduling(tenantId: string, vehicleId: string) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId },
      include: { seatMap: { include: { seats: true } } },
    });
    if (!vehicle) return null;
    const expiredDocumentTypes = await this.expiredBlockingDocumentTypes({ vehicleId });
    return {
      id: vehicle.id,
      tenantId: vehicle.tenantId,
      plateNumber: vehicle.plateNumber,
      capacity: vehicle.capacity,
      status: vehicle.status,
      hasBlockingExpiredDocuments: expiredDocumentTypes.length > 0,
      expiredDocumentTypes,
      seatMap: {
        id: vehicle.seatMap.id,
        seats: vehicle.seatMap.seats.map((s) => ({ id: s.id, seatNumber: s.seatNumber, rowIndex: s.rowIndex, colIndex: s.colIndex, type: s.type })),
      },
    };
  }
}
