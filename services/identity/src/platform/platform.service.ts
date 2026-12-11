import { Injectable } from '@nestjs/common';
import { notFound, skipTake, toPage } from '@busos/common';
import { PLATFORM_ROLES, type PlatformRole } from '@busos/contracts';
import type { Prisma } from '../generated/prisma/client.js';

import { PrismaService } from '../prisma.service.js';
import type { ListPlatformUsersQueryDto } from './platform.dto.js';

const USER_SELECT = {
  id: true,
  email: true,
  phone: true,
  fullName: true,
  isSuperAdmin: true,
  platformRole: true,
  createdAt: true,
  memberships: {
    select: {
      role: true,
      status: true,
      tenant: { select: { id: true, name: true, slug: true } },
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class PlatformService {
  constructor(private readonly prisma: PrismaService) {}

  /** Cross-tenant user search: `tenantSlug`/`role`/`status` filter on the user's memberships, `q` on name/email. */
  async listUsers(query: ListPlatformUsersQueryDto) {
    const { tenantSlug, role, status, q } = query;
    const where: Prisma.UserWhereInput = {};

    if (q) {
      where.OR = [
        { fullName: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (tenantSlug || role || status) {
      where.memberships = {
        some: {
          ...(tenantSlug ? { tenant: { slug: tenantSlug } } : {}),
          ...(role ? { role } : {}),
          ...(status ? { status } : {}),
        },
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: { createdAt: 'desc' },
        ...skipTake(query),
      }),
      this.prisma.user.count({ where }),
    ]);

    return toPage(items, total, query);
  }

  /** The fixed catalog of tenant-less platform-staff roles. */
  listRoleCatalog(): PlatformRole[] {
    return [...PLATFORM_ROLES];
  }

  /** Every user who currently holds a platform role. */
  listPlatformAdmins() {
    return this.prisma.user.findMany({
      where: { platformRole: { not: null } },
      select: { id: true, fullName: true, email: true, phone: true, platformRole: true, isSuperAdmin: true },
      orderBy: { fullName: 'asc' },
    });
  }

  /**
   * Assigns/changes a user's platform role. `PLATFORM_SUPER_ADMIN` also flips `isSuperAdmin` on,
   * since that boolean remains the actual auth-bypass flag every guard checks - the other
   * platform roles are metadata only for now (see role-permissions.ts in tenancy for the same
   * "catalog now, enforcement later" pattern already used for tenant-scoped permissions).
   */
  async assignPlatformRole(userId: string, role: PlatformRole) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw notFound('User');

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        platformRole: role,
        isSuperAdmin: role === 'PLATFORM_SUPER_ADMIN' ? true : user.isSuperAdmin,
      },
      select: { id: true, fullName: true, email: true, platformRole: true, isSuperAdmin: true },
    });
  }
}
