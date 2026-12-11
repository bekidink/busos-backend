import { Controller, Get, Headers, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser, forbidden, skipTake, toPage } from '@busos/common';

import { PaymentService } from './payment.service.js';
import { ListPlatformTransactionsDto } from './payment.dto.js';

/**
 * Cross-tenant payment transactions, for platform administration only.
 *
 * Routed at `platform-transactions` rather than nesting under `platform/...`: that prefix is
 * already claimed by platform-billing (see packages/contracts/src/modules.ts), so - following
 * the same workaround Identity already used there for its own tenant-less admin routes - this
 * gets its own distinct top-level prefix instead of carving a sub-path out of another
 * service's namespace.
 *
 * Gated strictly on a *tenant-less* isSuperAdmin: a superadmin who also carries a tenantId
 * (e.g. staff who were separately granted platform-manager rights on their own tenant) must
 * NOT be able to use this route to see other tenants' data. That's why this deliberately
 * does not reuse the `@Roles()`-with-no-roles / Identity's `assertSuperAdmin(user)` pattern
 * (see tenancy.controller.ts) - both only check `user.isSuperAdmin` and would let a
 * tenant-scoped superadmin through too.
 */
@ApiBearerAuth()
@ApiTags('platform')
@Controller('platform-transactions')
export class PlatformController {
  constructor(private readonly paymentService: PaymentService) {}

  @Get()
  async listTransactions(
    @CurrentUser() user: AuthUser,
    @Headers('authorization') authorization: string | undefined,
    @Query() query: ListPlatformTransactionsDto,
  ) {
    this.assertPlatformAdmin(user);

    let tenantId: string | undefined;
    if (query.tenantSlug) {
      const resolved = await this.paymentService.resolveTenantIdBySlug(authorization ?? '', query.tenantSlug);
      // An unknown slug is a valid (if empty) filter result, not a client error - mirrors how
      // an unmatched status/method filter just yields zero rows rather than a 404.
      if (!resolved) {
        return { ...toPage([], 0, query), summary: { count: 0, totalAmountCents: 0 } };
      }
      tenantId = resolved;
    }

    const { items, total, totalAmountCents } = await this.paymentService.listPlatformTransactions(
      { tenantId, status: query.status, method: query.method, dateFrom: query.dateFrom, dateTo: query.dateTo },
      skipTake(query),
    );
    return { ...toPage(items, total, query), summary: { count: total, totalAmountCents } };
  }

  private assertPlatformAdmin(user: AuthUser) {
    if (!user.isSuperAdmin || user.tenantId) {
      throw forbidden('This action is restricted to platform administrators (no tenant membership).');
    }
  }
}
