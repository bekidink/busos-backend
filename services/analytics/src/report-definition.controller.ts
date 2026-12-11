import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { CreateReportDefinitionDto } from './report-definition.dto.js';
import { ReportDefinitionService } from './report-definition.service.js';

/** Saved/scheduled report definitions - the one piece of state this mostly-stateless reporting
 * service owns. "Scheduled" is aspirational today: see ReportDefinitionService.run for the
 * synchronous run-it-now stub this task implements instead of a real cron scheduler. */
@ApiBearerAuth()
@ApiTags('analytics')
@Controller('analytics/report-definitions')
export class ReportDefinitionController {
  constructor(private readonly reportDefinitions: ReportDefinitionService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateReportDefinitionDto) {
    return this.reportDefinitions.create(tenantId, user.userId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(@CurrentTenantId() tenantId: string) {
    return this.reportDefinitions.list(tenantId);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete(':id')
  remove(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.reportDefinitions.remove(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Post(':id/run')
  run(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.reportDefinitions.run(tenantId, id);
  }
}
