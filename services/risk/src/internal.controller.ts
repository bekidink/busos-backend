import { Body, Controller, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';

import { ActivityObservationService } from './activity-observation.service.js';
import { RecordActivityDto } from './activity-observation.dto.js';

/**
 * Every route here is called by another service, never directly by a staff/end-user client -
 * kept under 'internal/' (same convention as approvals'/booking's own InternalController) so
 * the gateway's isInternalPath check always 404s it from outside, regardless of what's in the
 * public route table.
 */
@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly observations: ActivityObservationService) {}

  /** No `allowedServices` allow-list - any service may report an activity it observed, same as
   * approvals' internal create route. Always succeeds; see ActivityObservationService.record. */
  @Internal()
  @Post('activity-observations/record')
  record(@Body() dto: RecordActivityDto) {
    return this.observations.record(dto);
  }
}
