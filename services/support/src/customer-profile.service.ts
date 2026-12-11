import { Injectable } from '@nestjs/common';
import { badRequest, notFound } from '@busos/common';

import type { Prisma } from './generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';
import type { UpdateCustomerProfileDto, UpsertCustomerProfileDto } from './customer-profile.dto.js';

@Injectable()
export class CustomerProfileService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Create-or-upsert by phone and/or email. Looked up within the tenant by
   * either identifier (an OR, not a combined unique key, since phone and
   * email are each individually-unique-per-tenant but not jointly unique) -
   * if a row already matches on either, it's updated in place rather than
   * duplicated.
   */
  async upsert(tenantId: string, dto: UpsertCustomerProfileDto) {
    if (!dto.phone && !dto.email) {
      throw badRequest('phone_or_email_required', 'A customer profile needs a phone and/or email.');
    }

    const existing = await this.prisma.customerProfile.findFirst({
      where: {
        tenantId,
        OR: [dto.phone ? { phone: dto.phone } : undefined, dto.email ? { email: dto.email } : undefined].filter(
          (c): c is { phone: string } | { email: string } => c !== undefined,
        ),
      },
    });

    const consentGiven = dto.marketingConsent !== undefined;

    if (existing) {
      return this.prisma.customerProfile.update({
        where: { id: existing.id },
        data: {
          phone: dto.phone ?? existing.phone,
          email: dto.email ?? existing.email,
          contactPreferences: (dto.contactPreferences ?? existing.contactPreferences) as unknown as Prisma.InputJsonValue,
          marketingConsent: dto.marketingConsent ?? existing.marketingConsent,
          consentUpdatedAt: consentGiven ? new Date() : existing.consentUpdatedAt,
          notes: dto.notes ?? existing.notes,
        },
      });
    }

    return this.prisma.customerProfile.create({
      data: {
        tenantId,
        phone: dto.phone,
        email: dto.email,
        contactPreferences: (dto.contactPreferences ?? {}) as unknown as Prisma.InputJsonValue,
        marketingConsent: dto.marketingConsent ?? false,
        consentUpdatedAt: consentGiven ? new Date() : null,
        notes: dto.notes,
      },
    });
  }

  /** Staff search by phone or email (partial match on either). Tenant-scoped. */
  list(tenantId: string, filters: { phone?: string; email?: string }) {
    return this.prisma.customerProfile.findMany({
      where: {
        tenantId,
        phone: filters.phone ? { contains: filters.phone } : undefined,
        email: filters.email ? { contains: filters.email, mode: 'insensitive' } : undefined,
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async get(tenantId: string, id: string) {
    const profile = await this.prisma.customerProfile.findFirst({ where: { id, tenantId } });
    if (!profile) throw notFound('Customer profile');
    return profile;
  }

  async update(tenantId: string, id: string, dto: UpdateCustomerProfileDto) {
    const profile = await this.prisma.customerProfile.findFirst({ where: { id, tenantId } });
    if (!profile) throw notFound('Customer profile');

    const consentGiven = dto.marketingConsent !== undefined;

    return this.prisma.customerProfile.update({
      where: { id },
      data: {
        phone: dto.phone ?? profile.phone,
        email: dto.email ?? profile.email,
        contactPreferences: (dto.contactPreferences ?? profile.contactPreferences) as unknown as Prisma.InputJsonValue,
        marketingConsent: dto.marketingConsent ?? profile.marketingConsent,
        consentUpdatedAt: consentGiven ? new Date() : profile.consentUpdatedAt,
        notes: dto.notes ?? profile.notes,
      },
    });
  }
}
