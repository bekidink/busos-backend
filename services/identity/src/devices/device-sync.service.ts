import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma.service.js';
import type { ListSyncCommandsQueryDto, PushSyncCommandDto } from './device-sync.dto.js';
import { DevicesService } from './devices.service.js';

export interface SyncCommandOutcome {
  clientCommandId: string;
  status: 'ACCEPTED' | 'DUPLICATE' | 'OUT_OF_SEQUENCE';
  resultDetail: Record<string, unknown> | null;
}

@Injectable()
export class DeviceSyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly devices: DevicesService,
  ) {}

  /**
   * Processes a batch of locally-queued commands in order. Each command is independently
   * idempotent (replaying the same clientCommandId just echoes its original outcome) and
   * sequence-checked against the device's own `lastSyncSequence` - a gap is recorded as
   * OUT_OF_SEQUENCE and does NOT advance the cursor, so the device knows to resend starting
   * from the right point. Only `commandType: "PING"` has a real effect; any other type is still
   * durably journaled as ACCEPTED with a resultDetail noting it's logged-only for now.
   */
  async push(tenantId: string, deviceId: string, commands: PushSyncCommandDto[]): Promise<SyncCommandOutcome[]> {
    const device = await this.devices.findInTenant(tenantId, deviceId);
    let cursor = device.lastSyncSequence ?? 0;
    const outcomes: SyncCommandOutcome[] = [];

    for (const cmd of commands) {
      const existing = await this.prisma.syncCommand.findUnique({
        where: { deviceId_clientCommandId: { deviceId, clientCommandId: cmd.clientCommandId } },
      });
      if (existing) {
        outcomes.push({
          clientCommandId: cmd.clientCommandId,
          status: existing.status as 'ACCEPTED' | 'DUPLICATE' | 'OUT_OF_SEQUENCE',
          resultDetail: existing.resultDetail as Record<string, unknown> | null,
        });
        continue;
      }

      if (cmd.sequence <= cursor) {
        const resultDetail = { reason: 'sequence_already_processed', lastSyncSequence: cursor };
        await this.prisma.syncCommand.create({
          data: {
            tenantId,
            deviceId,
            clientCommandId: cmd.clientCommandId,
            sequence: cmd.sequence,
            commandType: cmd.commandType,
            payload: cmd.payload as never,
            status: 'DUPLICATE',
            resultDetail: resultDetail as never,
          },
        });
        outcomes.push({ clientCommandId: cmd.clientCommandId, status: 'DUPLICATE', resultDetail });
        continue;
      }

      if (cmd.sequence > cursor + 1) {
        const resultDetail = { reason: 'sequence_gap', expectedSequence: cursor + 1, receivedSequence: cmd.sequence };
        await this.prisma.syncCommand.create({
          data: {
            tenantId,
            deviceId,
            clientCommandId: cmd.clientCommandId,
            sequence: cmd.sequence,
            commandType: cmd.commandType,
            payload: cmd.payload as never,
            status: 'OUT_OF_SEQUENCE',
            resultDetail: resultDetail as never,
          },
        });
        outcomes.push({ clientCommandId: cmd.clientCommandId, status: 'OUT_OF_SEQUENCE', resultDetail });
        continue;
      }

      // cmd.sequence === cursor + 1: process it.
      const resultDetail =
        cmd.commandType === 'PING'
          ? { reason: 'ping_acknowledged' }
          : { reason: 'command_type_not_yet_implemented', note: 'Recorded in the journal only; no business logic executes for this command type yet.' };

      await this.prisma.$transaction([
        this.prisma.syncCommand.create({
          data: {
            tenantId,
            deviceId,
            clientCommandId: cmd.clientCommandId,
            sequence: cmd.sequence,
            commandType: cmd.commandType,
            payload: cmd.payload as never,
            status: 'ACCEPTED',
            resultDetail: resultDetail as never,
          },
        }),
        this.prisma.device.update({
          where: { id: deviceId },
          data: { lastSyncSequence: cmd.sequence, lastSyncAt: new Date() },
        }),
      ]);
      cursor = cmd.sequence;
      outcomes.push({ clientCommandId: cmd.clientCommandId, status: 'ACCEPTED', resultDetail });
    }

    return outcomes;
  }

  async list(tenantId: string, deviceId: string, query: ListSyncCommandsQueryDto) {
    await this.devices.findInTenant(tenantId, deviceId);
    return this.prisma.syncCommand.findMany({
      where: {
        deviceId,
        status: query.status,
        sequence: query.sinceSequence !== undefined ? { gt: query.sinceSequence } : undefined,
      },
      orderBy: { sequence: 'asc' },
      take: 500,
    });
  }

  async cursor(tenantId: string, deviceId: string) {
    const device = await this.devices.findInTenant(tenantId, deviceId);
    return { lastSyncSequence: device.lastSyncSequence ?? null };
  }
}
