import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { RejectOwnerDto } from './dto/reject-owner.dto';
import { ApprovalStatus, UserRole, SyncType, BackupStatus, NotificationType } from '@prisma/client';
import { forgetAuthUser } from '../auth/strategies/auth-user-cache';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  // 1. Platform-wide Dashboard Analytics (Excludes Super Admin accounts from customer statistics)
  async getPlatformDashboard() {
    const [
      totalTenants,
      totalProperties,
      totalBookings,
      totalRevenueResult,
      pendingApplications,
      totalUsersCount,
      approvedApplications,
      rejectedApplications,
      activeProperties,
    ] = await Promise.all([
      // Count organization customer tenants
      this.prisma.organization.count(),
      // Count active properties
      this.prisma.property.count({ where: { deletedAt: null } }),
      // Count total bookings across all properties
      this.prisma.booking.count({ where: { deletedAt: null } }),
      // Aggregate revenue excluding deleted bookings
      this.prisma.booking.aggregate({
        where: { deletedAt: null },
        _sum: { totalAmount: true },
      }),
      // Count pending owner approval applications
      this.prisma.user.count({
        where: {
          role: UserRole.OWNER,
          approvalStatus: ApprovalStatus.PENDING,
          deletedAt: null,
        },
      }),
      // Count total customer users (excluding SUPER_ADMIN)
      this.prisma.user.count({
        where: {
          role: { not: UserRole.SUPER_ADMIN },
          deletedAt: null,
        },
      }),
      this.prisma.user.count({ where: { role: UserRole.OWNER, approvalStatus: ApprovalStatus.APPROVED, deletedAt: null } }),
      this.prisma.user.count({ where: { role: UserRole.OWNER, approvalStatus: ApprovalStatus.REJECTED, deletedAt: null } }),
      this.prisma.property.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
    ]);

    const recentTenants = await this.prisma.organization.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { properties: true, users: true },
        },
        users: {
          where: { role: UserRole.OWNER },
          select: {
            id: true,
            email: true,
            approvalStatus: true,
            owner: { select: { fullName: true } },
          },
        },
      },
    });

    return {
      totalTenants,
      totalProperties,
      totalBookings,
      totalRevenue: Number(totalRevenueResult._sum.totalAmount || 0),
      pendingApplications,
      approvedApplications,
      rejectedApplications,
      activeProperties,
      totalCustomerUsers: totalUsersCount,
      recentTenants,
    };
  }

  // 2. Tenant Directory List
  async getAllTenants(search?: string) {
    const q = search?.trim();
    const tenants = await this.prisma.organization.findMany({
      where: q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { slug: { contains: q, mode: 'insensitive' } },
              { users: { some: { email: { contains: q, mode: 'insensitive' } } } },
            ],
          }
        : undefined,
      include: {
        _count: {
          select: {
            properties: true,
            users: true,
          },
        },
        users: {
          where: { role: UserRole.OWNER },
          select: {
            id: true,
            email: true,
            approvalStatus: true,
            owner: { select: { fullName: true } },
          },
        },
        properties: {
          where: { deletedAt: null },
          select: { id: true, name: true, city: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      count: tenants.length,
      tenants,
    };
  }

  // 3. Tenant Deep-Dive View (Bookings, Agencies, Staff, Backup History)
  async getTenantDeepDive(tenantId: string) {
    const tenant = await this.prisma.organization.findUnique({
      where: { id: tenantId },
      include: {
        properties: {
          where: { deletedAt: null },
          include: {
            roomTypes: { select: { id: true, name: true, totalUnits: true } },
            roomUnits: { select: { id: true, unitNumber: true, cleanlinessStatus: true } },
          },
        },
        users: {
          where: { deletedAt: null },
          select: {
            id: true,
            email: true,
            role: true,
            approvalStatus: true,
            createdAt: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant organization with ID "${tenantId}" not found`);
    }

    const propertyIds = tenant.properties.map((p) => p.id);

    // Aggregate Bookings, Agencies, and Backup History across tenant properties
    const [recentBookings, agencies, backupLogs, totalBookings] = await Promise.all([
      this.prisma.booking.findMany({
        where: { propertyId: { in: propertyIds }, deletedAt: null },
        take: 20,
        orderBy: { createdAt: 'desc' },
        include: {
          guest: { select: { fullName: true, phone: true } },
          roomType: { select: { name: true } },
        },
      }),
      this.prisma.agency.findMany({
        where: { propertyId: { in: propertyIds } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.backupLog.findMany({
        where: { propertyId: { in: propertyIds } },
        take: 20,
        orderBy: { createdAt: 'desc' },
        include: { property: { select: { name: true } } },
      }),
      this.prisma.booking.count({ where: { propertyId: { in: propertyIds }, deletedAt: null } }),
    ]);

    return {
      tenant,
      metrics: {
        totalProperties: tenant.properties.length,
        totalUsers: tenant.users.length,
        totalBookings,
        totalAgencies: agencies.length,
      },
      recentBookings,
      agencies,
      backupLogs,
    };
  }

  // 4. Backup Operation Logs Table API
  async getBackupLogs(filters: { status?: string; organizationId?: string } = {}) {
    const status = filters.status && ['IN_PROGRESS', 'SUCCESS', 'FAILED'].includes(filters.status) ? (filters.status as BackupStatus) : undefined;
    const logs = await this.prisma.backupLog.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(filters.organizationId ? { property: { organizationId: filters.organizationId } } : {}),
      },
      take: 200,
      orderBy: { createdAt: 'desc' },
      include: {
        property: {
          select: {
            id: true,
            name: true,
            organization: { select: { name: true } },
          },
        },
      },
    });

    return {
      count: logs.length,
      logs,
    };
  }

  /**
   * Record-count snapshot for every active property (one backup_logs row each).
   * Lets the Super Admin see, per tenant, how many records exist and whether the check succeeded.
   */
  async runBackupSnapshot(syncType: SyncType = SyncType.MANUAL) {
    const properties = await this.prisma.property.findMany({
      where: { deletedAt: null },
      select: { id: true },
    });

    let succeeded = 0;
    let failed = 0;
    for (const property of properties) {
      try {
        const where = { propertyId: property.id };
        const [bookings, guests, units, invoices, agencies, payments] = await Promise.all([
          this.prisma.booking.count({ where: { ...where, deletedAt: null } }),
          this.prisma.guest.count({ where }),
          this.prisma.roomUnit.count({ where }),
          this.prisma.invoice.count({ where }),
          this.prisma.agency.count({ where }),
          this.prisma.payment.count({ where: { booking: { propertyId: property.id } } }),
        ]);
        await this.recordBackupLog({
          propertyId: property.id,
          syncType,
          status: BackupStatus.SUCCESS,
          recordCounts: { bookings, guests, units, invoices, agencies, payments },
        });
        succeeded++;
      } catch (err: any) {
        await this.recordBackupLog({
          propertyId: property.id,
          syncType,
          status: BackupStatus.FAILED,
          recordCounts: {},
          errorMessage: err?.message ?? 'Unknown error',
        });
        failed++;
      }
    }
    return { properties: properties.length, succeeded, failed };
  }

  /** Searchable user directory across every tenant, for block / unblock. */
  async getUsers(filters: { search?: string; role?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 25));
    const q = filters.search?.trim();
    const role = filters.role && (Object.values(UserRole) as string[]).includes(filters.role) ? (filters.role as UserRole) : undefined;
    const where = {
      deletedAt: null,
      ...(role ? { role } : {}),
      ...(q
        ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' as const } },
              { phone: { contains: q } },
              { owner: { fullName: { contains: q, mode: 'insensitive' as const } } },
              { organization: { name: { contains: q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          phone: true,
          role: true,
          isActive: true,
          approvalStatus: true,
          lastLoginAt: true,
          createdAt: true,
          owner: { select: { fullName: true } },
          organization: { select: { id: true, name: true, subscriptionStatus: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { users, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  // 5. Helper to record Backup & Sync log entry
  async recordBackupLog(data: {
    propertyId: string;
    syncType?: SyncType;
    status?: BackupStatus;
    recordCounts?: any;
    errorMessage?: string;
  }) {
    return this.prisma.backupLog.create({
      data: {
        propertyId: data.propertyId,
        syncType: data.syncType || SyncType.MANUAL,
        status: data.status || BackupStatus.SUCCESS,
        recordCounts: data.recordCounts || { bookings: 0, guests: 0, units: 0 },
        errorMessage: data.errorMessage || null,
      },
    });
  }

  // 6. Get List of Owner Account Applications
  async getPendingOwners(status?: string) {
    const whereClause: any = {
      role: UserRole.OWNER,
      deletedAt: null,
    };

    if (status && status !== 'ALL') {
      whereClause.approvalStatus = status as ApprovalStatus;
    }

    const pendingUsers = await this.prisma.user.findMany({
      where: whereClause,
      select: {
        id: true,
        email: true,
        phone: true,
        role: true,
        approvalStatus: true,
        createdAt: true,
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        owner: {
          select: {
            id: true,
            fullName: true,
            whatsappNumber: true,
            defaultProperty: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      count: pendingUsers.length,
      pendingOwners: pendingUsers,
    };
  }

  // 7. Approve Pending Owner Account
  async approveOwner(userId: string) {
    forgetAuthUser(userId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { owner: true },
    });

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException('User account not found');
    }

    if (user.role !== UserRole.OWNER) {
      throw new BadRequestException('Target user is not an Owner account');
    }

    if (user.approvalStatus === ApprovalStatus.APPROVED) {
      return { message: 'Owner account is already approved', user };
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        approvalStatus: ApprovalStatus.APPROVED,
        rejectionReason: null,
      },
      select: {
        id: true,
        email: true,
        role: true,
        approvalStatus: true,
        organizationId: true,
      },
    });

    // First thing the owner sees in the bell after their first sign-in.
    await this.prisma.notification.create({
      data: {
        organizationId: user.organizationId,
        title: 'Your account is approved',
        message: 'Welcome to Orvyn. Add your property details and room types to start taking bookings.',
        type: NotificationType.APPROVAL,
        targetRole: UserRole.OWNER,
      },
    });

    return {
      message: `Owner account (${user.email}) approved successfully. User can now log in.`,
      user: updatedUser,
    };
  }

  // 8. Reject Pending Owner Account with Rejection Reason
  async rejectOwner(userId: string, dto: RejectOwnerDto) {
    forgetAuthUser(userId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException('User account not found');
    }

    if (user.role !== UserRole.OWNER) {
      throw new BadRequestException('Target user is not an Owner account');
    }

    const rejectionReason = dto?.rejectionReason || 'Registration application was not approved by Super Admin.';

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        approvalStatus: ApprovalStatus.REJECTED,
        rejectionReason,
      },
      select: {
        id: true,
        email: true,
        role: true,
        approvalStatus: true,
        rejectionReason: true,
      },
    });

    // Revoke active refresh tokens
    await this.prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    // Kept on the tenant's record. A rejected owner cannot sign in, so the reason is also shown at login.
    await this.prisma.notification.create({
      data: {
        organizationId: user.organizationId,
        title: 'Your registration was not approved',
        message: rejectionReason,
        type: NotificationType.REJECTION,
        targetRole: UserRole.OWNER,
      },
    });

    return {
      message: `Owner account (${user.email}) rejected.`,
      user: updatedUser,
    };
  }

  // 9. Legacy alias for all organizations
  async getAllOrganizations() {
    return this.getAllTenants();
  }

  // 10. Toggle User Block Status (IsActive)
  async toggleUserBlockStatus(userId: string, isActive: boolean) {
    forgetAuthUser(userId);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException(`User with ID "${userId}" not found`);
    }

    if (user.role === UserRole.SUPER_ADMIN) {
      throw new BadRequestException('Cannot block Super Admin accounts');
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: { isActive },
      select: { id: true, email: true, isActive: true, role: true },
    });

    if (!isActive) {
      // Revoke all active refresh tokens for the blocked user
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return {
      message: `User ${user.email} is now ${isActive ? 'active' : 'blocked'}.`,
      user: updatedUser,
    };
  }

  // 11. Toggle Tenant Organization Subscription Status (Suspend/Activate)
  async toggleOrganizationStatus(orgId: string, status: any) {
    forgetAuthUser();
    const allowed = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED'];
    if (!allowed.includes(status)) {
      throw new BadRequestException(`Invalid status "${status}". Use one of: ${allowed.join(', ')}`);
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      include: { users: { select: { id: true } } },
    });

    if (!org) {
      throw new NotFoundException(`Organization with ID "${orgId}" not found`);
    }

    const updatedOrg = await this.prisma.organization.update({
      where: { id: orgId },
      data: { subscriptionStatus: status },
    });

    if (status === 'CANCELLED' || status === 'PAST_DUE') {
      const userIds = org.users.map((u) => u.id);
      await this.prisma.refreshToken.updateMany({
        where: { userId: { in: userIds }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return {
      message: `Organization "${org.name}" status updated to ${status}.`,
      organization: updatedOrg,
    };
  }

  // 12. Invoice Templates Management
  async getInvoiceTemplates() {
    return this.prisma.invoiceTemplate.findMany({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
      include: {
        organization: { select: { id: true, name: true } },
      },
    });
  }

  async createInvoiceTemplate(dto: {
    name: string;
    htmlContent: string;
    isDefault?: boolean;
    organizationId?: string;
  }) {
    // If no org ID specified, fallback to system org or default org
    let targetOrgId = dto.organizationId;
    if (!targetOrgId) {
      const systemOrg = await this.prisma.organization.findFirst({
        where: { slug: 'orvyn-system-admin' },
      });
      targetOrgId = systemOrg?.id || (await this.prisma.organization.findFirst())?.id;
    }

    if (!targetOrgId) {
      throw new BadRequestException('No organization found to attach template');
    }

    if (dto.isDefault) {
      await this.prisma.invoiceTemplate.updateMany({
        where: { organizationId: targetOrgId },
        data: { isDefault: false },
      });
    }

    return this.prisma.invoiceTemplate.create({
      data: {
        organizationId: targetOrgId,
        name: dto.name,
        htmlContent: dto.htmlContent,
        isDefault: dto.isDefault || false,
        status: 'PUBLISHED',
      },
    });
  }

  async updateInvoiceTemplate(
    id: string,
    dto: { name?: string; htmlContent?: string; isDefault?: boolean },
  ) {
    const template = await this.prisma.invoiceTemplate.findUnique({ where: { id } });
    if (!template) {
      throw new NotFoundException(`Invoice template with ID "${id}" not found`);
    }

    if (dto.isDefault) {
      await this.prisma.invoiceTemplate.updateMany({
        where: { organizationId: template.organizationId },
        data: { isDefault: false },
      });
    }

    return this.prisma.invoiceTemplate.update({
      where: { id },
      data: {
        name: dto.name ?? template.name,
        htmlContent: dto.htmlContent ?? template.htmlContent,
        isDefault: dto.isDefault ?? template.isDefault,
        version: template.version + 1,
      },
    });
  }

  async setDefaultInvoiceTemplate(id: string) {
    const template = await this.prisma.invoiceTemplate.findUnique({ where: { id } });
    if (!template) {
      throw new NotFoundException(`Invoice template with ID "${id}" not found`);
    }

    await this.prisma.invoiceTemplate.updateMany({
      where: { organizationId: template.organizationId },
      data: { isDefault: false },
    });

    return this.prisma.invoiceTemplate.update({
      where: { id },
      data: { isDefault: true },
    });
  }
}

