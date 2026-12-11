import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '@busos/common';

import { assertPlatformAdmin } from './assert-platform-admin.js';
import { CreateIncidentDto, PostIncidentUpdateDto } from './incident.dto.js';
import { IncidentService } from './incident.service.js';
import { CreateMaintenanceWindowDto, UpdateMaintenanceWindowDto } from './maintenance-window.dto.js';
import { MaintenanceWindowService } from './maintenance-window.service.js';
import { CreateServiceComponentDto, UpdateServiceComponentDto } from './service-component.dto.js';
import { ServiceComponentService } from './service-component.service.js';

/**
 * Platform-only admin surface for managing the status page: components, incidents and their
 * timelines, and maintenance windows. Gated by manually checking `isSuperAdmin && !tenantId`
 * (see assert-platform-admin.ts) rather than `@Roles()`, since a platform admin has no tenant
 * membership for `@Roles()` to match against - same pattern as
 * services/platform-billing/src/platform-admin.controller.ts.
 *
 * Deliberately under its own `/status-page/admin` prefix rather than reusing the public
 * `/status-page/components` etc. paths with different HTTP methods: the public GET
 * `/status-page/components` already has a fixed, different shape (publicly-listed only, joined
 * with live health) than the admin listing needs (every component, for management) - a
 * distinct path avoids overloading one route with two incompatible behaviors.
 */
@ApiBearerAuth()
@ApiTags('status-page-admin')
@Controller('status-page/admin')
export class StatusPageAdminController {
  constructor(
    private readonly components: ServiceComponentService,
    private readonly incidents: IncidentService,
    private readonly maintenance: MaintenanceWindowService,
  ) {}

  // ---- Components ----

  @Get('components')
  listComponents(@CurrentUser() user: AuthUser) {
    assertPlatformAdmin(user);
    return this.components.listAll();
  }

  @Post('components')
  createComponent(@CurrentUser() user: AuthUser, @Body() dto: CreateServiceComponentDto) {
    assertPlatformAdmin(user);
    return this.components.create(dto);
  }

  @Patch('components/:id')
  updateComponent(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateServiceComponentDto) {
    assertPlatformAdmin(user);
    return this.components.update(id, dto);
  }

  // ---- Incidents ----

  @Post('incidents')
  createIncident(@CurrentUser() user: AuthUser, @Body() dto: CreateIncidentDto) {
    assertPlatformAdmin(user);
    return this.incidents.create(user.userId, dto);
  }

  @Post('incidents/:id/updates')
  postIncidentUpdate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PostIncidentUpdateDto) {
    assertPlatformAdmin(user);
    return this.incidents.postUpdate(id, dto);
  }

  // ---- Maintenance windows ----

  @Post('maintenance-windows')
  createMaintenanceWindow(@CurrentUser() user: AuthUser, @Body() dto: CreateMaintenanceWindowDto) {
    assertPlatformAdmin(user);
    return this.maintenance.create(dto);
  }

  @Get('maintenance-windows')
  listMaintenanceWindows(@CurrentUser() user: AuthUser) {
    assertPlatformAdmin(user);
    return this.maintenance.listAll();
  }

  @Patch('maintenance-windows/:id')
  updateMaintenanceWindow(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateMaintenanceWindowDto,
  ) {
    assertPlatformAdmin(user);
    return this.maintenance.update(id, dto);
  }
}
