import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { DevicesService } from './devices.service.js';
import { DeviceSyncService } from './device-sync.service.js';
import { EnrollDeviceDto, ListDevicesQueryDto } from './devices.dto.js';
import { ListSyncCommandsQueryDto, PushSyncBatchDto } from './device-sync.dto.js';

@ApiBearerAuth()
@ApiTags('devices')
@Controller('devices')
export class DevicesController {
  constructor(
    private readonly devicesService: DevicesService,
    private readonly deviceSync: DeviceSyncService,
  ) {}

  /** Any logged-in staff user may enroll their own device. */
  @Post('enroll')
  enroll(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: EnrollDeviceDto) {
    return this.devicesService.enroll(tenantId, user.userId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(@CurrentTenantId() tenantId: string, @Query() query: ListDevicesQueryDto) {
    return this.devicesService.list(tenantId, query.status);
  }

  /** Called by the device itself, periodically. */
  @Post(':id/sync-ping')
  syncPing(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.devicesService.syncPing(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/revoke')
  revoke(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.devicesService.revoke(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/reactivate')
  reactivate(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.devicesService.reactivate(tenantId, id);
  }

  /** Called by the device itself to push a batch of locally-queued commands. */
  @Post(':id/sync/push')
  push(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: PushSyncBatchDto) {
    return this.deviceSync.push(tenantId, id, dto.commands);
  }

  @Roles('OWNER', 'ADMIN')
  @Get(':id/sync/commands')
  listSyncCommands(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Query() query: ListSyncCommandsQueryDto) {
    return this.deviceSync.list(tenantId, id, query);
  }

  /** Lets a device figure out where to resume uploading from after reconnecting. */
  @Get(':id/sync/cursor')
  cursor(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.deviceSync.cursor(tenantId, id);
  }
}
