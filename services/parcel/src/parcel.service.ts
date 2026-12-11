import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import { env } from './config.js';
import { PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import type {
  BookParcelDto,
  CreateParcelClaimDto,
  LogCustodyEventDto,
  SetRestrictedItemCheckDto,
  UpdateParcelClaimDto,
} from './parcel.dto.js';

const TRANSITIONS: Record<string, string[]> = {
  BOOKED: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

function trackingCode() {
  return `PCL-${randomBytes(4).toString('hex').toUpperCase()}`;
}

@Injectable()
export class ParcelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  async bookParcel(tenantId: string, bookedByUserId: string | undefined, dto: BookParcelDto) {
    const trip = await this.peers.getTripSummary(tenantId, dto.tripId);
    if (trip.status !== 'SCHEDULED' && trip.status !== 'BOARDING') {
      throw badRequest('trip_closed', `This trip is ${trip.status.toLowerCase()} and no longer accepts parcels.`);
    }
    const feeCents = Math.ceil(dto.weightKg) * env.FEE_CENTS_PER_KG;

    return this.prisma.parcel.create({
      data: {
        tenantId,
        tripId: dto.tripId,
        trackingCode: trackingCode(),
        senderName: dto.senderName,
        senderPhone: dto.senderPhone,
        receiverName: dto.receiverName,
        receiverPhone: dto.receiverPhone,
        fromStopId: dto.fromStopId,
        toStopId: dto.toStopId,
        weightKg: dto.weightKg,
        declaredValueCents: dto.declaredValueCents ?? 0,
        feeCents,
        bookedByUserId,
      },
    });
  }

  list(
    tenantId: string,
    filters: { tripId?: string; status?: 'BOOKED' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED'; trackingCode?: string },
  ) {
    return this.prisma.parcel.findMany({
      where: {
        tenantId,
        tripId: filters.tripId,
        status: filters.status,
        trackingCode: filters.trackingCode,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getParcel(tenantId: string, parcelId: string) {
    const parcel = await this.prisma.parcel.findFirst({ where: { id: parcelId, tenantId } });
    if (!parcel) throw notFound('Parcel');
    return parcel;
  }

  async updateStatus(tenantId: string, parcelId: string, status: 'BOOKED' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED') {
    const parcel = await this.prisma.parcel.findFirst({ where: { id: parcelId, tenantId } });
    if (!parcel) throw notFound('Parcel');
    if (!TRANSITIONS[parcel.status]?.includes(status)) {
      throw badRequest('invalid_transition', `Cannot move a parcel from ${parcel.status} to ${status}.`);
    }
    return this.prisma.parcel.update({
      where: { id: parcelId },
      data: { status, deliveredAt: status === 'DELIVERED' ? new Date() : parcel.deliveredAt },
    });
  }

  // ---- Custody-chain / handover history ----

  async logCustodyEvent(tenantId: string, parcelId: string, handledByUserId: string, dto: LogCustodyEventDto) {
    const parcel = await this.prisma.parcel.findFirst({ where: { id: parcelId, tenantId } });
    if (!parcel) throw notFound('Parcel');
    return this.prisma.parcelCustodyEvent.create({
      data: {
        parcelId: parcel.id,
        handledByUserId,
        eventType: dto.eventType,
        location: dto.location,
        notes: dto.notes,
      },
    });
  }

  async listCustodyEvents(tenantId: string, parcelId: string) {
    const parcel = await this.prisma.parcel.findFirst({ where: { id: parcelId, tenantId } });
    if (!parcel) throw notFound('Parcel');
    return this.prisma.parcelCustodyEvent.findMany({
      where: { parcelId: parcel.id },
      orderBy: { occurredAt: 'asc' },
    });
  }

  // ---- Restricted-item check ----

  /**
   * Records staff's verification of a parcel's declared contents against the
   * restricted/prohibited-items policy. Deliberately does NOT drive a ParcelStatus
   * transition when FLAGGED: the existing status enum (BOOKED/IN_TRANSIT/DELIVERED/
   * CANCELLED) has no hold-equivalent value, and TRANSITIONS above treats CANCELLED
   * as final - a flagged-for-review parcel isn't necessarily a cancelled one. A
   * FLAGGED result is instead its own visible, filterable field on the parcel
   * (restrictedItemCheck), which listings/staff tooling can surface directly.
   */
  async setRestrictedItemCheck(tenantId: string, parcelId: string, dto: SetRestrictedItemCheckDto) {
    const parcel = await this.prisma.parcel.findFirst({ where: { id: parcelId, tenantId } });
    if (!parcel) throw notFound('Parcel');
    return this.prisma.parcel.update({
      where: { id: parcelId },
      data: {
        restrictedItemCheck: dto.result,
        restrictedItemCheckNote: dto.note ?? parcel.restrictedItemCheckNote,
      },
    });
  }

  // ---- Claims / settlement ----

  async fileClaim(tenantId: string, parcelId: string, dto: CreateParcelClaimDto) {
    const parcel = await this.prisma.parcel.findFirst({ where: { id: parcelId, tenantId } });
    if (!parcel) throw notFound('Parcel');
    return this.prisma.parcelClaim.create({
      data: {
        parcelId: parcel.id,
        claimantContact: dto.claimantContact,
        reason: dto.reason,
        description: dto.description,
      },
    });
  }

  async listClaimsForParcel(tenantId: string, parcelId: string) {
    const parcel = await this.prisma.parcel.findFirst({ where: { id: parcelId, tenantId } });
    if (!parcel) throw notFound('Parcel');
    return this.prisma.parcelClaim.findMany({ where: { parcelId: parcel.id }, orderBy: { createdAt: 'desc' } });
  }

  listClaims(tenantId: string, filters: { status?: 'OPEN' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SETTLED' }) {
    return this.prisma.parcelClaim.findMany({
      where: { parcel: { tenantId }, status: filters.status },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateClaim(tenantId: string, claimId: string, dto: UpdateParcelClaimDto) {
    const claim = await this.prisma.parcelClaim.findFirst({ where: { id: claimId, parcel: { tenantId } } });
    if (!claim) throw notFound('Claim');
    return this.prisma.parcelClaim.update({
      where: { id: claimId },
      data: {
        status: dto.status ?? claim.status,
        settlementAmountCents: dto.settlementAmountCents ?? claim.settlementAmountCents,
      },
    });
  }
}
