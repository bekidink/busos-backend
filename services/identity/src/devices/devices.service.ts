import { Injectable } from '@nestjs/common';
import { forbidden, notFound } from '@busos/common';

import { PrismaService } from '../prisma.service.js';
import type { EnrollDeviceDto } from './devices.dto.js';

@Injectable()
export class DevicesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Find-or-create by (tenantId, deviceIdentifier). A REVOKED device cannot silently
   * re-enroll itself - that requires a staff OWNER/ADMIN to explicitly reactivate it
   * first (see `reactivate` below).
   */
  async enroll(tenantId: string, userId: string, dto: EnrollDeviceDto) {
    const existing = await this.prisma.device.findUnique({
      where: { tenantId_deviceIdentifier: { tenantId, deviceIdentifier: dto.deviceIdentifier } },
    });

    if (existing) {
      if (existing.status === 'REVOKED') {
        throw forbidden('This device has been revoked. Ask an owner/admin to reactivate it before re-enrolling.');
      }
      return this.prisma.device.update({
        where: { id: existing.id },
        data: {
          userId,
          label: dto.label ?? existing.label,
          platform: dto.platform ?? existing.platform,
          appVersion: dto.appVersion ?? existing.appVersion,
        },
      });
    }

    return this.prisma.device.create({
      data: {
        tenantId,
        userId,
        deviceIdentifier: dto.deviceIdentifier,
        label: dto.label,
        platform: dto.platform,
        appVersion: dto.appVersion,
      },
    });
  }

  list(tenantId: string, status?: 'ACTIVE' | 'REVOKED') {
    return this.prisma.device.findMany({
      where: { tenantId, ...(status ? { status } : {}) },
      orderBy: { enrolledAt: 'desc' },
    });
  }

  /** Called by the device itself, periodically - no side effects beyond bumping `lastSyncAt`. */
  async syncPing(tenantId: string, deviceId: string) {
    const device = await this.findInTenant(tenantId, deviceId);
    return this.prisma.device.update({ where: { id: device.id }, data: { lastSyncAt: new Date() } });
  }

  async revoke(tenantId: string, deviceId: string) {
    const device = await this.findInTenant(tenantId, deviceId);
    if (device.status === 'REVOKED') return device;
    return this.prisma.device.update({
      where: { id: device.id },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
  }

  async reactivate(tenantId: string, deviceId: string) {
    const device = await this.findInTenant(tenantId, deviceId);
    if (device.status === 'ACTIVE') return device;
    return this.prisma.device.update({
      where: { id: device.id },
      data: { status: 'ACTIVE', revokedAt: null },
    });
  }

  /** Shared with DeviceSyncService - a device looked up by id must belong to the caller's tenant. */
  async findInTenant(tenantId: string, deviceId: string) {
    const device = await this.prisma.device.findUnique({ where: { id: deviceId } });
    if (!device || device.tenantId !== tenantId) throw notFound('Device');
    return device;
  }
}
