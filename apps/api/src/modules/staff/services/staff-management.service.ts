import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UpdateStaffRoleDto } from '../dto/update-staff-role.dto';
import { UserRole, StaffRole, StaffStatus } from '@prisma/client';
import { forgetAuthUser } from '../../auth/strategies/auth-user-cache';

@Injectable()
export class StaffManagementService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Update staff member role
   */
  async updateStaffRole(propertyId: string, staffId: string, dto: UpdateStaffRoleDto, rolesOrgId: string) {
    forgetAuthUser();
    const staff = await this.prisma.staffMember.findFirst({
      where: { id: staffId, propertyId },
    });

    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }

    let role: StaffRole = dto.role;
    if (dto.customRoleId) {
      const custom = await this.prisma.customRole.findFirst({
        where: { id: dto.customRoleId, organizationId: rolesOrgId },
      });
      if (!custom) throw new NotFoundException('Role not found');
      role = custom.baseRole as StaffRole;
    }
    // Staff role names are the same as the matching user role names.
    const mappedUserRole = UserRole[role];

    await this.prisma.$transaction([
      this.prisma.staffMember.update({
        where: { id: staff.id },
        data: { role },
      }),
      this.prisma.user.update({
        where: { id: staff.userId },
        data: { role: mappedUserRole, customRoleId: dto.customRoleId ?? null },
      }),
    ]);

    return {
      message: 'Role updated',
    };
  }

  /**
   * Suspend staff member access (Owner & Manager)
   */
  async suspendStaff(propertyId: string, staffId: string) {
    forgetAuthUser();
    const staff = await this.prisma.staffMember.findFirst({
      where: { id: staffId, propertyId },
    });

    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }

    await this.prisma.$transaction([
      this.prisma.staffMember.update({
        where: { id: staff.id },
        data: { status: StaffStatus.REMOVED },
      }),
      this.prisma.user.update({
        where: { id: staff.userId },
        data: { isActive: false },
      }),
    ]);

    return {
      message: 'Staff member suspended successfully',
      staffId: staff.id,
      status: StaffStatus.REMOVED,
    };
  }

  /**
   * Reactivate staff member access (Owner & Manager)
   */
  async reactivateStaff(propertyId: string, staffId: string) {
    forgetAuthUser();
    const staff = await this.prisma.staffMember.findFirst({
      where: { id: staffId, propertyId },
    });

    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }

    await this.prisma.$transaction([
      this.prisma.staffMember.update({
        where: { id: staff.id },
        data: { status: StaffStatus.ACTIVE },
      }),
      this.prisma.user.update({
        where: { id: staff.userId },
        data: { isActive: true },
      }),
    ]);

    return {
      message: 'Staff member reactivated successfully',
      staffId: staff.id,
      status: StaffStatus.ACTIVE,
    };
  }

  /**
   * Permanently delete staff member (Owner ONLY)
   */
  async deleteStaffPermanently(isOwner: boolean, propertyId: string, staffId: string) {
    forgetAuthUser();
    if (!isOwner) {
      throw new ForbiddenException(
        'Action Forbidden: Only the property Owner can permanently delete a staff member. Managers can only suspend or reactivate staff.',
      );
    }

    const staff = await this.prisma.staffMember.findFirst({
      where: { id: staffId, propertyId },
    });

    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }

    await this.prisma.staffMember.delete({
      where: { id: staff.id },
    });

    return {
      message: 'Staff member permanently removed',
      staffId: staff.id,
    };
  }
}
