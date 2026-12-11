import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId } from '@busos/common';

import { ActivityObservationService } from './activity-observation.service.js';
import { ListActivityObservationsQueryDto } from './activity-observation.dto.js';
import { Roles } from '@busos/common';

@ApiBearerAuth()
@ApiTags('activity-observations')
@Controller('activity-observations')
export class ActivityObservationController {
  constructor(private readonly observations: ActivityObservationService) {}

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(@CurrentTenantId() tenantId: string, @Query() query: ListActivityObservationsQueryDto) {
    return this.observations.list(tenantId, query);
  }
}
