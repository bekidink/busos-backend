import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { type AuthUser, CurrentTenantId, CurrentUser, Roles } from '@busos/common';

import { DataOpsService } from './data-ops.service.js';
import { ExportQueryDto, ImportRowsQueryDto, PreviewImportDto } from './data-ops.dto.js';

/**
 * Bulk CSV import/export admin utility (PRD: operators migrating onto BusOS need to bulk-load
 * their existing route/stop + fare network instead of creating each one by hand, and export
 * current data for backup/reporting). Staff-only (@Roles), same tenant-scoped gating convention
 * as every other admin write in this monorepo - never isSuperAdmin alone.
 *
 * Deliberately raw-CSV-text-in-JSON-body rather than multipart file upload, to avoid pulling in
 * a new upload dependency for a first version - see PreviewImportDto.csvContent.
 */
@ApiBearerAuth()
@ApiTags('data-ops')
@Controller('data-ops')
export class DataOpsController {
  constructor(private readonly dataOps: DataOpsService) {}

  /**
   * Describes the expected CSV columns for a given importType - most useful for 'routes', whose
   * flat multi-row-per-route shape isn't self-explanatory (see data-ops.service.ts's
   * ROUTES_CSV_COLUMNS doc comment). Kept generic (keyed by any importType) rather than
   * routes-only since it was cheap to do for all three.
   */
  @Roles('OWNER', 'ADMIN')
  @Get('import-formats/:importType')
  getImportFormat(@Param('importType') importType: string) {
    return this.dataOps.getImportFormat(importType);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('imports/preview')
  preview(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: PreviewImportDto) {
    // CurrentTenantId (off the verified JWT) is the source of truth, never the body's own
    // tenantId field - a copy-pasted request body from another tenant must never let staff
    // import into a tenant they don't belong to.
    return this.dataOps.preview(tenantId, dto, user.userId);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('imports/:id')
  getJob(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Query() pagination: ImportRowsQueryDto) {
    return this.dataOps.getJob(tenantId, id, pagination);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('imports/:id/commit')
  commit(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.dataOps.commit(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('imports/:id/discard')
  discard(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.dataOps.discard(tenantId, id);
  }

  /**
   * Uses @Res() directly (same pattern as finance's ledger CSV export, see
   * services/finance/src/ledger/ledger.controller.ts) so the handler controls Content-Type and
   * Content-Disposition precisely rather than going through Nest's default JSON response.
   */
  @Roles('OWNER', 'ADMIN')
  @Get('export')
  async export(@CurrentTenantId() tenantId: string, @Query() query: ExportQueryDto, @Res() res: Response) {
    const { fileName, csv } = await this.dataOps.export(tenantId, query.exportType);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(csv);
  }
}
