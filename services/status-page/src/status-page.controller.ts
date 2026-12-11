import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@busos/common';

import { INCIDENT_STATUSES, type IncidentStatusValue } from './incident.dto.js';
import { IncidentService } from './incident.service.js';
import { OverviewService } from './overview.service.js';
import { ServiceComponentService } from './service-component.service.js';

const isIncidentStatus = (value: unknown): value is IncidentStatusValue =>
  typeof value === 'string' && (INCIDENT_STATUSES as readonly string[]).includes(value);

/**
 * Public "is BusOS up" surface - a standard status-page read-only API (status.github.com /
 * status.stripe.com pattern). Every route here is `@Public()`: no auth token required, same as
 * every service's own `/health/ready`. Platform-staff management lives on the separate
 * /status-page/admin/... surface (see StatusPageAdminController) to avoid colliding with these
 * public read routes under the same top-level prefix.
 */
@ApiTags('status-page')
@Controller('status-page')
export class StatusPageController {
  constructor(
    private readonly components: ServiceComponentService,
    private readonly incidents: IncidentService,
    private readonly overview: OverviewService,
  ) {}

  @Public()
  @Get('components')
  listComponents() {
    return this.components.listPublic();
  }

  @Public()
  @Get('overview')
  getOverview() {
    return this.overview.getOverview();
  }

  @Public()
  @Get('incidents')
  listIncidents(@Query('status') status?: string, @Query('limit') limit?: string) {
    const parsedLimit = limit ? Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100) : 20;
    return this.incidents.list(isIncidentStatus(status) ? status : undefined, parsedLimit);
  }
}
