import { Injectable } from '@nestjs/common';
import { badRequest, forbidden, notFound, type AuthUser } from '@busos/common';

import { env } from './config.js';
import { PrismaService } from './prisma.service.js';
import {
  SLA_HOURS_BY_PRIORITY,
  TERMINAL_TICKET_STATUSES,
  type AddMessageDto,
  type CreateGuestTicketDto,
  type CreateTicketDto,
  type TicketCategoryValue,
  type TicketPriorityValue,
  type TicketStatusValue,
} from './support.dto.js';

/** dueAt = now + SLA window for this priority (HIGH: 4h, MEDIUM: 24h, LOW: 72h). */
const computeDueAt = (priority: TicketPriorityValue): Date => {
  const hours = SLA_HOURS_BY_PRIORITY[priority];
  return new Date(Date.now() + hours * 60 * 60 * 1000);
};

export interface PlatformTicketFilters {
  tenantSlug?: string;
  status?: TicketStatusValue;
  priority?: TicketPriorityValue;
  category?: TicketCategoryValue;
  page: number;
  limit: number;
}

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  createTicket(tenantId: string, createdByUserId: string | undefined, dto: CreateTicketDto) {
    const priority = dto.priority ?? 'MEDIUM';
    return this.prisma.supportTicket.create({
      data: {
        tenantId,
        subject: dto.subject,
        description: dto.description,
        category: dto.category ?? 'GENERAL',
        priority,
        reporterType: dto.reporterType ?? 'STAFF',
        bookingId: dto.bookingId,
        tripId: dto.tripId,
        createdByUserId,
        dueAt: computeDueAt(priority),
      },
    });
  }

  /**
   * Guest (passenger) self-service ticket creation - no staff membership, so
   * reporterType is always CUSTOMER regardless of what's in the dto, and
   * created_by_user_id stays null (a guest token's subject is "guest:<uuid>",
   * not a real users-table row), same as booking's guest flow.
   */
  createGuestTicket(tenantId: string, dto: CreateGuestTicketDto) {
    if (!dto.bookingId && !dto.tripId) {
      throw badRequest('booking_or_trip_required', 'A guest ticket must reference a bookingId or tripId.');
    }
    return this.prisma.supportTicket.create({
      data: {
        tenantId,
        subject: dto.subject,
        description: dto.description,
        category: dto.category ?? 'GENERAL',
        priority: 'MEDIUM',
        reporterType: 'CUSTOMER',
        bookingId: dto.bookingId,
        tripId: dto.tripId,
        createdByUserId: null,
        dueAt: computeDueAt('MEDIUM'),
      },
    });
  }

  list(
    tenantId: string,
    filters: {
      status?: TicketStatusValue;
      category?: TicketCategoryValue;
    },
  ) {
    return this.prisma.supportTicket.findMany({
      where: { tenantId, status: filters.status, category: filters.category },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Cross-tenant ticket list for platform admins. Caller must already be
   * asserted super-admin (see SupportController.listPlatform) - this is the
   * data-access half, not the authorization check.
   */
  async listPlatform(filters: PlatformTicketFilters) {
    let tenantId: string | undefined;
    if (filters.tenantSlug) {
      tenantId = await this.resolveTenantId(filters.tenantSlug);
    }

    const where = {
      tenantId,
      status: filters.status,
      priority: filters.priority,
      category: filters.category,
    };

    const [items, total] = await Promise.all([
      this.prisma.supportTicket.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }),
      this.prisma.supportTicket.count({ where }),
    ]);

    return { items, meta: { page: filters.page, limit: filters.limit, total } };
  }

  /**
   * tenantSlug -> tenantId, via Identity's public tenant directory
   * (`GET /api/v1/tenants`, @Public(), no service token needed). Support has
   * no tenants table of its own and deliberately avoids taking on the full
   * internal-call-client/service-token wiring just for this one lookup.
   */
  private async resolveTenantId(tenantSlug: string): Promise<string> {
    if (!env.IDENTITY_URL) {
      throw badRequest('tenant_lookup_unavailable', 'IDENTITY_URL is not configured; cannot resolve tenantSlug.');
    }
    const res = await fetch(`${env.IDENTITY_URL.replace(/\/+$/, '')}/api/v1/tenants`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw badRequest('tenant_lookup_failed', 'Could not resolve tenantSlug.');
    const tenants = (await res.json()) as { id: string; slug: string }[];
    const tenant = tenants.find((t) => t.slug === tenantSlug);
    if (!tenant) throw notFound('Tenant');
    return tenant.id;
  }

  /**
   * Every ticket-level action accepts the caller's full AuthUser rather than
   * a plain tenantId, because a platform admin (isSuperAdmin, no tenant
   * membership) must be able to act on any tenant's ticket. A regular caller
   * still gets exactly the old behavior: scoped to their own tenant, 403 if
   * they have none.
   */
  private scopeFor(user: AuthUser): { tenantId?: string; isPlatformAdmin: boolean } {
    if (user.isSuperAdmin && !user.tenantId) return { isPlatformAdmin: true };
    if (!user.tenantId) throw forbidden('This action requires an active tenant membership.');
    return { tenantId: user.tenantId, isPlatformAdmin: false };
  }

  async getTicket(user: AuthUser, ticketId: string) {
    const { tenantId } = this.scopeFor(user);
    const ticket = await this.prisma.supportTicket.findFirst({
      where: { id: ticketId, tenantId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!ticket) throw notFound('Support ticket');
    return ticket;
  }

  async addMessage(user: AuthUser, ticketId: string, authorUserId: string | undefined, authorLabel: string, dto: AddMessageDto) {
    const { tenantId } = this.scopeFor(user);
    const ticket = await this.prisma.supportTicket.findFirst({ where: { id: ticketId, tenantId } });
    if (!ticket) throw notFound('Support ticket');
    return this.prisma.supportMessage.create({ data: { ticketId, authorUserId, authorLabel, body: dto.body } });
  }

  async updateStatus(user: AuthUser, ticketId: string, status: TicketStatusValue) {
    const { tenantId } = this.scopeFor(user);
    const ticket = await this.prisma.supportTicket.findFirst({ where: { id: ticketId, tenantId } });
    if (!ticket) throw notFound('Support ticket');
    return this.prisma.supportTicket.update({ where: { id: ticketId }, data: { status } });
  }

  async assign(user: AuthUser, ticketId: string, assignedToUserId: string) {
    const { tenantId } = this.scopeFor(user);
    const ticket = await this.prisma.supportTicket.findFirst({ where: { id: ticketId, tenantId } });
    if (!ticket) throw notFound('Support ticket');
    return this.prisma.supportTicket.update({ where: { id: ticketId }, data: { assignedToUserId, status: 'IN_PROGRESS' } });
  }

  /** Bumps escalationLevel by one and stamps escalatedAt. Staff-only (see controller's @Roles). */
  async escalate(user: AuthUser, ticketId: string) {
    const { tenantId } = this.scopeFor(user);
    const ticket = await this.prisma.supportTicket.findFirst({ where: { id: ticketId, tenantId } });
    if (!ticket) throw notFound('Support ticket');
    return this.prisma.supportTicket.update({
      where: { id: ticketId },
      data: { escalationLevel: { increment: 1 }, escalatedAt: new Date() },
    });
  }

  /** Tickets past their SLA dueAt that haven't reached a terminal status yet. Tenant-scoped. */
  listOverdue(tenantId: string) {
    return this.prisma.supportTicket.findMany({
      where: {
        tenantId,
        dueAt: { lt: new Date() },
        status: { notIn: [...TERMINAL_TICKET_STATUSES] },
      },
      orderBy: { dueAt: 'asc' },
    });
  }
}
