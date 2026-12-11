import { Injectable } from '@nestjs/common';

import type { IncidentImpactValue } from './incident.dto.js';
import { IncidentService } from './incident.service.js';
import { MaintenanceWindowService } from './maintenance-window.service.js';
import { ServiceComponentService } from './service-component.service.js';

export type OverallStatus = 'OPERATIONAL' | 'DEGRADED' | 'MAJOR_OUTAGE';

const IMPACT_RANK: Record<IncidentImpactValue, number> = { NONE: 0, MINOR: 1, MAJOR: 2, CRITICAL: 3 };

/**
 * GET /status-page/overview: the one call a status-page frontend needs for its landing view -
 * overall status, active incidents, and upcoming/in-progress maintenance, computed fresh from
 * current component health plus unresolved incidents (never cached/stored - see
 * ServiceComponentService.listPublic and IncidentService.listActive).
 */
@Injectable()
export class OverviewService {
  constructor(
    private readonly components: ServiceComponentService,
    private readonly incidents: IncidentService,
    private readonly maintenance: MaintenanceWindowService,
  ) {}

  async getOverview() {
    const [componentsWithHealth, activeIncidents, maintenanceWindows] = await Promise.all([
      this.components.listPublic(),
      this.incidents.listActive(),
      this.maintenance.listActiveOrUpcoming(),
    ]);

    const anyComponentDown = componentsWithHealth.some((c) => c.status === 'down');
    const anyComponentDegraded = componentsWithHealth.some((c) => c.status === 'degraded');

    const worstIncidentImpact = activeIncidents.reduce<IncidentImpactValue>(
      (worst, incident) => (IMPACT_RANK[incident.impact as IncidentImpactValue] > IMPACT_RANK[worst] ? (incident.impact as IncidentImpactValue) : worst),
      'NONE',
    );

    // MAJOR/CRITICAL incident impact or a fully unreachable component => MAJOR_OUTAGE.
    // A MINOR incident or a merely degraded (reachable-but-unhealthy) component => DEGRADED.
    // Neither => OPERATIONAL. Resolving the triggering incident/degraded component returns
    // this to OPERATIONAL on the very next read - there's no stored "current status" to reset.
    let overallStatus: OverallStatus = 'OPERATIONAL';
    if (anyComponentDown || worstIncidentImpact === 'MAJOR' || worstIncidentImpact === 'CRITICAL') {
      overallStatus = 'MAJOR_OUTAGE';
    } else if (anyComponentDegraded || worstIncidentImpact === 'MINOR') {
      overallStatus = 'DEGRADED';
    }

    return { overallStatus, components: componentsWithHealth, activeIncidents, maintenanceWindows };
  }
}
