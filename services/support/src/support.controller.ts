import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowGuest, CurrentTenantId, CurrentUser, Roles, type AuthUser } from '@busos/common';

import { SupportService } from './support.service.js';
import {
  AddMessageDto,
  AssignTicketDto,
  CreateGuestTicketDto,
  CreateTicketDto,
  UpdateTicketStatusDto,
  type TicketCategoryValue,
  type TicketPriorityValue,
  type TicketStatusValue,
} from './support.dto.js';

@ApiBearerAuth()
@ApiTags('support')
@Controller('tickets')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post()
  createTicket(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateTicketDto) {
    return this.supportService.createTicket(tenantId, user.userId, dto);
  }

  /**
   * Passenger self-service issue reporting - no staff account needed. Mirrors
   * booking's `@AllowGuest()` pattern: the guest token is tenant-scoped (so
   * `@CurrentTenantId()` still resolves), but reporterType is forced to
   * CUSTOMER server-side regardless of what's posted here.
   */
  @AllowGuest()
  @Post('guest')
  createGuestTicket(@CurrentTenantId() tenantId: string, @Body() dto: CreateGuestTicketDto) {
    return this.supportService.createGuestTicket(tenantId, dto);
  }

  @Get()
  list(
    @CurrentTenantId() tenantId: string,
    @Query('status') status?: TicketStatusValue,
    @Query('category') category?: TicketCategoryValue,
  ) {
    return this.supportService.list(tenantId, { status, category });
  }

  // ---- Ticket-level actions. These take the full AuthUser (not
  // @CurrentTenantId()) because a platform admin (isSuperAdmin, no tenant
  // membership) must be able to read/respond to/reassign/escalate any
  // tenant's ticket; SupportService.scopeFor() decides, per caller, whether
  // that's "this tenant only" or "any tenant". See SupportService for details.

  /**
   * SLA breach list - tickets past dueAt that aren't RESOLVED/CLOSED yet.
   * Declared before ':ticketId' below so Nest/Express doesn't swallow this
   * literal path as a :ticketId param match.
   */
  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Get('overdue')
  listOverdue(@CurrentTenantId() tenantId: string) {
    return this.supportService.listOverdue(tenantId);
  }

  @Get(':ticketId')
  getTicket(@CurrentUser() user: AuthUser, @Param('ticketId') ticketId: string) {
    return this.supportService.getTicket(user, ticketId);
  }

  @Post(':ticketId/messages')
  addMessage(@CurrentUser() user: AuthUser, @Param('ticketId') ticketId: string, @Body() dto: AddMessageDto) {
    const isPlatformAdmin = user.isSuperAdmin && !user.tenantId;
    const authorLabel = isPlatformAdmin ? 'platform-admin' : (user.role ?? 'staff');
    return this.supportService.addMessage(user, ticketId, isPlatformAdmin ? undefined : user.userId, authorLabel, dto);
  }

  @Patch(':ticketId/status')
  updateStatus(@CurrentUser() user: AuthUser, @Param('ticketId') ticketId: string, @Body() dto: UpdateTicketStatusDto) {
    return this.supportService.updateStatus(user, ticketId, dto.status);
  }

  @Patch(':ticketId/assign')
  assign(@CurrentUser() user: AuthUser, @Param('ticketId') ticketId: string, @Body() dto: AssignTicketDto) {
    return this.supportService.assign(user, ticketId, dto.assignedToUserId);
  }

  @Roles('OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR')
  @Post(':ticketId/escalate')
  escalate(@CurrentUser() user: AuthUser, @Param('ticketId') ticketId: string) {
    return this.supportService.escalate(user, ticketId);
  }
}
