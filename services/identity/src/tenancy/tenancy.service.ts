import { Injectable } from '@nestjs/common';
import { badRequest, conflict, notFound } from '@busos/common';
import * as argon2 from 'argon2';

import { PrismaService } from '../prisma.service.js';
import type { CreateBranchDto, CreateMembershipDto } from './tenancy.dto.js';

@Injectable()
export class TenancyService {
  constructor(private readonly prisma: PrismaService) {}

  getTenant(tenantId: string) {
    return this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }).catch(() => {
      throw notFound('Tenant');
    });
  }

  createBranch(tenantId: string, dto: CreateBranchDto) {
    return this.prisma.branch.create({ data: { tenantId, ...dto } });
  }

  listBranches(tenantId: string) {
    return this.prisma.branch.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
  }

  async createMembership(tenantId: string, dto: CreateMembershipDto) {
    let user = await this.prisma.user.findFirst({
      where: { OR: [{ email: dto.email }, ...(dto.phone ? [{ phone: dto.phone }] : [])] },
    });

    if (user) {
      const existing = await this.prisma.membership.findUnique({
        where: { tenantId_userId: { tenantId, userId: user.id } },
      });
      if (existing) throw conflict('already_member', 'This person is already a member of your organization.');
    } else {
      if (!dto.temporaryPassword) {
        throw badRequest('account_missing', 'No account exists for that email yet — provide a temporaryPassword to create one.');
      }
      const passwordHash = await argon2.hash(dto.temporaryPassword);
      user = await this.prisma.user.create({
        data: { email: dto.email, phone: dto.phone, fullName: dto.fullName, passwordHash },
      });
    }

    return this.prisma.membership.create({
      data: { tenantId, userId: user.id, role: dto.role, branchId: dto.branchId },
      include: { user: { select: { id: true, fullName: true, email: true, phone: true } }, branch: true },
    });
  }

  listMemberships(tenantId: string) {
    return this.prisma.membership.findMany({
      where: { tenantId },
      include: { user: { select: { id: true, fullName: true, email: true, phone: true } }, branch: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async suspendMembership(tenantId: string, membershipId: string) {
    const membership = await this.prisma.membership.findFirst({ where: { id: membershipId, tenantId } });
    if (!membership) throw notFound('Membership');
    return this.prisma.membership.update({ where: { id: membershipId }, data: { status: 'SUSPENDED' } });
  }

  async reactivateMembership(tenantId: string, membershipId: string) {
    const membership = await this.prisma.membership.findFirst({ where: { id: membershipId, tenantId } });
    if (!membership) throw notFound('Membership');
    return this.prisma.membership.update({ where: { id: membershipId }, data: { status: 'ACTIVE' } });
  }
}
