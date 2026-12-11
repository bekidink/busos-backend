import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController } from '@nestjs/swagger';
import { CurrentUser, forbidden, type AuthUser } from '@busos/common';

import { SupportService } from './support.service.js';
import type { TicketCategoryValue, TicketPriorityValue, TicketStatusValue } from './support.dto.js';

const clampPage = (value: unknown, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
};

/**
 * Cross-tenant ticket visibility for platform administrators (tenant-less
 * `isSuperAdmin` users). Served at `/api/v1/platform-support-tickets`, not
 * `/api/v1/platform/support-tickets` as originally specced: '/api/v1/platform'
 * is already claimed as a catch-all prefix by platform-billing (and the
 * pattern matcher treats any route pattern as a prefix match, so a sub-path
 * nested under it would silently be shadowed - see the comments next to this
 * route's entry in packages/contracts/src/modules.ts). A distinct top-level
 * prefix was required here; this one mirrors the payment service's
 * '/api/v1/platform-transactions' fix for the identical collision.
 */
@ApiBearerAuth()
@ApiExcludeController() // platform-admin-only; keep it out of the public tenant-facing API docs
@Controller('platform-support-tickets')
export class PlatformTicketsController {
  constructor(private readonly supportService: SupportService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('tenantSlug') tenantSlug?: string,
    @Query('status') status?: TicketStatusValue,
    @Query('priority') priority?: TicketPriorityValue,
    @Query('category') category?: TicketCategoryValue,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // A tenant-less isSuperAdmin is the platform admin; isSuperAdmin alone is not enough -
    // some seeded staff accounts (e.g. a demo tenant owner) carry isSuperAdmin:true on their
    // user row while still acting within a tenant membership, and must stay tenant-scoped.
    if (!user.isSuperAdmin || user.tenantId) throw forbidden('This action is restricted to platform administrators.');

    const pageNum = clampPage(page, 1);
    const limitNum = Math.min(Math.max(clampPage(limit, 20), 1), 100);

    return this.supportService.listPlatform({ tenantSlug, status, priority, category, page: pageNum, limit: limitNum });
  }
}
