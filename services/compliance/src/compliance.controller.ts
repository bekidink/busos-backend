import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { ComplianceService } from './compliance.service.js';

@ApiBearerAuth()
@ApiTags('compliance')
@Controller('audit-log')
export class ComplianceController {
  constructor(private readonly complianceService: ComplianceService) {}

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('eventType') eventType?: string,
    @Query('producer') producer?: string,
    @Query('aggregateId') aggregateId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.complianceService.list(tenantId, { eventType, producer, aggregateId, from, to });
  }
}
