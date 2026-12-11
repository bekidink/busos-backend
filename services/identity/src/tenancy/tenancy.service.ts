import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppError, badRequest, conflict, forbidden, notFound, type AuthUser } from '@busos/common';
import { MEMBERSHIP_ROLES, type MembershipRole } from '@busos/contracts';
import * as argon2 from 'argon2';

import { PrismaService } from '../prisma.service.js';
import { PeersService } from '../peers.service.js';
import { DEFAULT_ROLE_PERMISSIONS, type Permission } from './role-permissions.js';
import type {
  CreateBranchDto,
  CreateBrandDto,
  CreateDepartmentDto,
  CreateLegalEntityDto,
  CreateMembershipDto,
  CreateOperatorGroupDto,
  GrantPlatformManagerDto,
  UpdateBranchDto,
  UpdateBrandDto,
  UpdateDepartmentDto,
  UpdateLegalEntityDto,
  UpdateMembershipRoleDto,
  UpdateOperatorGroupDto,
  UpdateRolePermissionsDto,
  UpdateTenantStatusDto,
} from './tenancy.dto.js';

@Injectable()
export class TenancyService {
  private readonly logger = new Logger('TenancyService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly peers: PeersService,
  ) {}

  getTenant(tenantId: string) {
    return this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }).catch(() => {
      throw notFound('Tenant');
    });
  }

  /** Public operator directory for the passenger booking site - no account or tenant context needed yet. */
  listPublicTenants() {
    return this.prisma.tenant.findMany({
      where: { status: { not: 'SUSPENDED' } },
      select: { id: true, name: true, slug: true },
      orderBy: { name: 'asc' },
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

    const membership = await this.prisma.membership.create({
      data: { tenantId, userId: user.id, role: dto.role, branchId: dto.branchId },
      include: { user: { select: { id: true, fullName: true, email: true, phone: true } }, branch: true },
    });

    // Fire-and-forget usage metering: never let a metering failure affect a membership that
    // already succeeded. See PeersService.callPlatformBilling.
    this.peers.callPlatformBilling(tenantId, 'staff_users', 1).catch((error) => {
      this.logger.error(`Failed to report staff_users usage for tenant ${tenantId}: ${error}`);
    });

    return membership;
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

  async updateMembershipRole(tenantId: string, membershipId: string, dto: UpdateMembershipRoleDto) {
    const membership = await this.prisma.membership.findFirst({ where: { id: membershipId, tenantId } });
    if (!membership) throw notFound('Membership');
    return this.prisma.membership.update({
      where: { id: membershipId },
      data: { role: dto.role },
      include: { user: { select: { id: true, fullName: true, email: true, phone: true } }, branch: true },
    });
  }

  async updateBranch(tenantId: string, branchId: string, dto: UpdateBranchDto) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, tenantId } });
    if (!branch) throw notFound('Branch');
    if (dto.legalEntityId) {
      const entity = await this.prisma.legalEntity.findFirst({ where: { id: dto.legalEntityId, tenantId } });
      if (!entity) throw notFound('LegalEntity');
    }
    return this.prisma.branch.update({ where: { id: branchId }, data: dto });
  }

  async setBranchActive(tenantId: string, branchId: string, active: boolean) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, tenantId } });
    if (!branch) throw notFound('Branch');
    return this.prisma.branch.update({ where: { id: branchId }, data: { active } });
  }

  // ---- Organizational reference data: operator groups, legal entities, brands, departments ----
  // Plain CRUD reference data, same tenant-scoped find-then-update pattern as Branch above.

  createOperatorGroup(tenantId: string, dto: CreateOperatorGroupDto) {
    return this.prisma.operatorGroup.create({ data: { tenantId, ...dto } });
  }

  listOperatorGroups(tenantId: string) {
    return this.prisma.operatorGroup.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
  }

  async updateOperatorGroup(tenantId: string, operatorGroupId: string, dto: UpdateOperatorGroupDto) {
    const group = await this.prisma.operatorGroup.findFirst({ where: { id: operatorGroupId, tenantId } });
    if (!group) throw notFound('OperatorGroup');
    return this.prisma.operatorGroup.update({ where: { id: operatorGroupId }, data: dto });
  }

  async createLegalEntity(tenantId: string, dto: CreateLegalEntityDto) {
    if (dto.operatorGroupId) await this.assertOperatorGroupInTenant(tenantId, dto.operatorGroupId);
    return this.prisma.legalEntity.create({ data: { tenantId, ...dto } });
  }

  listLegalEntities(tenantId: string) {
    return this.prisma.legalEntity.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
  }

  async updateLegalEntity(tenantId: string, legalEntityId: string, dto: UpdateLegalEntityDto) {
    const entity = await this.prisma.legalEntity.findFirst({ where: { id: legalEntityId, tenantId } });
    if (!entity) throw notFound('LegalEntity');
    if (dto.operatorGroupId) await this.assertOperatorGroupInTenant(tenantId, dto.operatorGroupId);
    return this.prisma.legalEntity.update({ where: { id: legalEntityId }, data: dto });
  }

  async createBrand(tenantId: string, dto: CreateBrandDto) {
    if (dto.legalEntityId) await this.assertLegalEntityInTenant(tenantId, dto.legalEntityId);
    return this.prisma.brand.create({ data: { tenantId, ...dto } });
  }

  listBrands(tenantId: string) {
    return this.prisma.brand.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
  }

  async updateBrand(tenantId: string, brandId: string, dto: UpdateBrandDto) {
    const brand = await this.prisma.brand.findFirst({ where: { id: brandId, tenantId } });
    if (!brand) throw notFound('Brand');
    if (dto.legalEntityId) await this.assertLegalEntityInTenant(tenantId, dto.legalEntityId);
    return this.prisma.brand.update({ where: { id: brandId }, data: dto });
  }

  async createDepartment(tenantId: string, dto: CreateDepartmentDto) {
    if (dto.branchId) await this.assertBranchInTenant(tenantId, dto.branchId);
    return this.prisma.department.create({ data: { tenantId, ...dto } });
  }

  listDepartments(tenantId: string) {
    return this.prisma.department.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
  }

  async updateDepartment(tenantId: string, departmentId: string, dto: UpdateDepartmentDto) {
    const department = await this.prisma.department.findFirst({ where: { id: departmentId, tenantId } });
    if (!department) throw notFound('Department');
    if (dto.branchId) await this.assertBranchInTenant(tenantId, dto.branchId);
    return this.prisma.department.update({ where: { id: departmentId }, data: dto });
  }

  private async assertOperatorGroupInTenant(tenantId: string, operatorGroupId: string) {
    const group = await this.prisma.operatorGroup.findFirst({ where: { id: operatorGroupId, tenantId } });
    if (!group) throw notFound('OperatorGroup');
  }

  private async assertLegalEntityInTenant(tenantId: string, legalEntityId: string) {
    const entity = await this.prisma.legalEntity.findFirst({ where: { id: legalEntityId, tenantId } });
    if (!entity) throw notFound('LegalEntity');
  }

  private async assertBranchInTenant(tenantId: string, branchId: string) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, tenantId } });
    if (!branch) throw notFound('Branch');
  }

  // ---- Platform/super-admin ----

  assertSuperAdmin(user: AuthUser) {
    if (!user.isSuperAdmin) throw forbidden('This action is restricted to platform administrators.');
  }

  listAllTenants() {
    return this.prisma.tenant.findMany({
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        timezone: true,
        createdAt: true,
        _count: { select: { memberships: true, branches: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateTenantStatus(tenantId: string, dto: UpdateTenantStatusDto) {
    await this.getTenant(tenantId);
    return this.prisma.tenant.update({ where: { id: tenantId }, data: { status: dto.status } });
  }

  listPlatformManagers() {
    return this.prisma.user.findMany({
      where: { isSuperAdmin: true },
      select: { id: true, fullName: true, email: true, phone: true },
      orderBy: { fullName: 'asc' },
    });
  }

  async grantPlatformManager(dto: GrantPlatformManagerDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      throw new AppError(HttpStatus.NOT_FOUND, 'user_not_found', 'No user with that email has a BusOS account yet.');
    }
    return this.prisma.user.update({
      where: { id: user.id },
      data: { isSuperAdmin: true },
      select: { id: true, fullName: true, email: true, isSuperAdmin: true },
    });
  }

  async revokePlatformManager(requestingUser: AuthUser, userId: string) {
    // Soft guard rather than a hard block: a super-admin revoking their own access is
    // unusual enough to flag, but not unsafe (another platform manager can always re-grant
    // it, and DB access always remains) - so we warn in the response instead of rejecting.
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { isSuperAdmin: false },
      select: { id: true, fullName: true, email: true, isSuperAdmin: true },
    });
    const selfRevoke = requestingUser.userId === userId;
    return { ...user, warning: selfRevoke ? 'You just revoked your own platform-manager access.' : undefined };
  }

  private async seedDefaultRolePermissionsIfMissing(tenantId: string) {
    const existing = await this.prisma.rolePermission.findFirst({ where: { tenantId } });
    if (existing) return;
    const rows = MEMBERSHIP_ROLES.flatMap((role) =>
      DEFAULT_ROLE_PERMISSIONS[role].map((permission) => ({ tenantId, role, permission })),
    );
    if (rows.length === 0) return;
    await this.prisma.rolePermission.createMany({ data: rows, skipDuplicates: true });
  }

  async getRolePermissions(tenantId: string): Promise<Record<MembershipRole, Permission[]>> {
    await this.seedDefaultRolePermissionsIfMissing(tenantId);
    const rows = await this.prisma.rolePermission.findMany({ where: { tenantId } });
    const result = Object.fromEntries(MEMBERSHIP_ROLES.map((role) => [role, [] as Permission[]])) as Record<
      MembershipRole,
      Permission[]
    >;
    for (const row of rows) result[row.role].push(row.permission as Permission);
    return result;
  }

  async updateRolePermissions(tenantId: string, role: MembershipRole, dto: UpdateRolePermissionsDto) {
    await this.seedDefaultRolePermissionsIfMissing(tenantId);
    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { tenantId, role } }),
      this.prisma.rolePermission.createMany({
        data: dto.permissions.map((permission) => ({ tenantId, role, permission })),
        skipDuplicates: true,
      }),
    ]);
    return this.getRolePermissions(tenantId);
  }
}
