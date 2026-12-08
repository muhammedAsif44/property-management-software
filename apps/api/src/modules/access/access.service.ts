import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import {
  DEFAULT_PERMISSIONS,
  EDITABLE_ROLES,
  ModulePermissions,
  PERMISSION_MODULES,
  normalizePermissions,
} from './permission-modules';
import { CreateCustomRoleDto, UpdateCustomRoleDto } from './dto/role.dto';
import { rolesOrganizationId } from './roles-organization';

@Injectable()
export class AccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * What a user may do. `customised` is false when the user is on an untouched
   * built-in role, in which case only the existing role guards apply.
   */
  async resolve(user: Pick<AuthUser, 'id' | 'role' | 'organizationId'>): Promise<{
    permissions: ModulePermissions;
    customised: boolean;
    roleName: string | null;
  }> {
    if (user.role === UserRole.OWNER || user.role === UserRole.SUPER_ADMIN) {
      return { permissions: DEFAULT_PERMISSIONS[user.role], customised: false, roleName: null };
    }

    const record = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { customRole: true },
    });
    if (record?.customRole) {
      return {
        permissions: normalizePermissions(record.customRole.permissions),
        customised: true,
        roleName: record.customRole.name,
      };
    }

    const saved = await this.prisma.rolePermission.findUnique({
      where: { organizationId_role: { organizationId: await rolesOrganizationId(this.prisma, user), role: user.role } },
    });
    return saved
      ? { permissions: normalizePermissions(saved.permissions), customised: true, roleName: null }
      : { permissions: DEFAULT_PERMISSIONS[user.role], customised: false, roleName: null };
  }

  async listRoles(actor: AuthUser) {
    const organizationId = await rolesOrganizationId(this.prisma, actor);
    const [saved, custom, counts] = await Promise.all([
      this.prisma.rolePermission.findMany({ where: { organizationId } }),
      this.prisma.customRole.findMany({
        where: { organizationId },
        orderBy: { name: 'asc' },
        include: { _count: { select: { users: true } } },
      }),
      this.prisma.user.groupBy({
        by: ['role'],
        where: {
          deletedAt: null,
          customRoleId: null,
          OR: [
            { organizationId },
            { staffMemberships: { some: { property: { owner: { user: { organizationId } } } } } },
          ],
        },
        _count: { _all: true },
      }),
    ]);

    const userCount = (role: UserRole) => counts.find((c) => c.role === role)?._count._all ?? 0;

    return {
      modules: PERMISSION_MODULES,
      builtIn: [UserRole.OWNER, ...EDITABLE_ROLES].map((role) => {
        const row = saved.find((s) => s.role === role);
        return {
          role,
          locked: role === UserRole.OWNER,
          customised: Boolean(row),
          userCount: userCount(role),
          permissions: row ? normalizePermissions(row.permissions) : DEFAULT_PERMISSIONS[role],
        };
      }),
      custom: custom.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        baseRole: c.baseRole,
        userCount: c._count.users,
        permissions: normalizePermissions(c.permissions),
      })),
    };
  }

  private assertEditable(role: UserRole) {
    if (!EDITABLE_ROLES.includes(role)) throw new BadRequestException('This role cannot be changed');
  }

  async saveBuiltIn(actor: AuthUser, role: UserRole, input: unknown) {
    this.assertEditable(role);
    const permissions = normalizePermissions(input) as unknown as Prisma.InputJsonValue;
    const row = await this.prisma.rolePermission.upsert({
      where: { organizationId_role: { organizationId: actor.organizationId, role } },
      create: { organizationId: actor.organizationId, role, permissions },
      update: { permissions },
    });
    await this.record(actor, row.id, 'ROLE_PERMISSIONS_SAVED', { role, permissions });
    return { message: 'Permissions saved' };
  }

  async resetBuiltIn(actor: AuthUser, role: UserRole) {
    this.assertEditable(role);
    await this.prisma.rolePermission.deleteMany({ where: { organizationId: actor.organizationId, role } });
    await this.record(actor, role, 'ROLE_PERMISSIONS_RESET', { role });
    return { message: 'Role reset to defaults' };
  }

  async createCustom(actor: AuthUser, dto: CreateCustomRoleDto) {
    this.assertEditable(dto.baseRole);
    const name = dto.name.trim();
    const duplicate = await this.prisma.customRole.findFirst({
      where: { organizationId: actor.organizationId, name: { equals: name, mode: 'insensitive' } },
    });
    if (duplicate) throw new ConflictException('A role with this name already exists');

    const role = await this.prisma.customRole.create({
      data: {
        organizationId: actor.organizationId,
        name,
        description: dto.description?.trim() || null,
        baseRole: dto.baseRole,
        permissions: DEFAULT_PERMISSIONS[dto.baseRole] as unknown as Prisma.InputJsonValue,
      },
    });
    await this.record(actor, role.id, 'CUSTOM_ROLE_CREATED', { name, baseRole: dto.baseRole });
    return { message: 'Role created', id: role.id };
  }

  private async findCustom(organizationId: string, id: string) {
    const role = await this.prisma.customRole.findFirst({
      where: { id, organizationId },
      include: { _count: { select: { users: true } } },
    });
    if (!role) throw new NotFoundException('Role not found');
    return role;
  }

  async updateCustom(actor: AuthUser, id: string, dto: UpdateCustomRoleDto) {
    await this.findCustom(actor.organizationId, id);
    await this.prisma.customRole.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.description !== undefined && { description: dto.description.trim() || null }),
        ...(dto.permissions !== undefined && {
          permissions: normalizePermissions(dto.permissions) as unknown as Prisma.InputJsonValue,
        }),
      },
    });
    await this.record(actor, id, 'CUSTOM_ROLE_UPDATED', dto);
    return { message: 'Role saved' };
  }

  async deleteCustom(actor: AuthUser, id: string) {
    const role = await this.findCustom(actor.organizationId, id);
    if (role._count.users > 0) {
      throw new ConflictException('Give these accounts another role first');
    }
    await this.prisma.customRole.delete({ where: { id } });
    await this.record(actor, id, 'CUSTOM_ROLE_DELETED', { name: role.name });
    return { message: 'Role deleted' };
  }

  async activity(organizationId: string) {
    const entries = await this.prisma.auditLog.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { actorUser: { select: { email: true } } },
    });
    return {
      entries: entries.map((e) => ({
        id: e.id,
        action: e.action,
        entityType: e.entityType,
        actor: e.actorUser.email,
        createdAt: e.createdAt,
      })),
    };
  }

  private record(actor: AuthUser, entityId: string, action: string, afterState: unknown) {
    return this.audit.log({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      entityType: 'role',
      entityId,
      action,
      afterState,
    });
  }
}
