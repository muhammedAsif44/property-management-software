import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Response } from 'express';
import { PrismaService } from '../../database/prisma.service';
import { TokenService } from './services/token.service';
import { PasswordService } from './services/password.service';
import { LoginDto } from './dto/login.dto';
import { OwnerSignupDto } from './dto/owner-signup.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ChangeEmailDto } from './dto/change-email.dto';
import { StaffSignupDto } from './dto/staff-signup.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { forgetAuthUser } from './strategies/auth-user-cache';
import { UserRole, ApprovalStatus, StaffStatus, NotificationType } from '@prisma/client';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
    private readonly passwordService: PasswordService,
  ) {}

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 1. Owner Signup (Company Level Registration)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async ownerSignup(dto: OwnerSignupDto) {
    const emailNormalized = dto.email.toLowerCase().trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: emailNormalized },
    });

    if (existingUser) {
      if (existingUser.role !== UserRole.OWNER && existingUser.role !== UserRole.SUPER_ADMIN) {
        throw new ConflictException(
          'This email was invited as a staff member. Please select "Joining as Invited Staff?" tab to set your password and log in.',
        );
      }
      throw new ConflictException('An account with this email address already exists');
    }

    const timestamp = Date.now();
    const cleanOrgSlug = dto.organizationName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const slug = `${cleanOrgSlug}-${timestamp}`;

    const passwordHash = await this.passwordService.hashPassword(dto.password);

    // Create Organization, User (Pending), and Owner Profile
    const result = await this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: {
          name: dto.organizationName,
          slug,
          billingEmail: emailNormalized,
          maxProperties: 10,
        },
      });

      const user = await tx.user.create({
        data: {
          organizationId: organization.id,
          email: emailNormalized,
          passwordHash,
          phone: dto.phone,
          role: UserRole.OWNER,
          approvalStatus: ApprovalStatus.PENDING,
          isActive: true,
        },
      });

      const owner = await tx.owner.create({
        data: {
          userId: user.id,
          organizationId: organization.id,
          fullName: dto.name,
          whatsappNumber: dto.phone,
        },
      });

      return { user, organization, owner };
    });

    // Tell every Super Admin there is a sign-up waiting. Best effort: never block registration on it.
    try {
      const admins = await this.prisma.user.findMany({
        where: { role: UserRole.SUPER_ADMIN, deletedAt: null, isActive: true },
        select: { organizationId: true },
      });
      const orgIds = [...new Set(admins.map((a) => a.organizationId))];
      if (orgIds.length > 0) {
        await this.prisma.notification.createMany({
          data: orgIds.map((organizationId) => ({
            organizationId,
            title: 'New owner waiting for approval',
            message: `${dto.name} (${emailNormalized}) registered ${dto.organizationName}.`,
            type: NotificationType.APPROVAL,
            targetRole: UserRole.SUPER_ADMIN,
          })),
        });
      }
    } catch {
      // Notification failure must not undo a successful sign-up.
    }

    return {
      message: 'Company & Owner registration submitted successfully. Your account is pending Super Admin approval.',
      approvalStatus: ApprovalStatus.PENDING,
      user: {
        id: result.user.id,
        email: result.user.email,
        role: result.user.role,
        organizationName: result.organization.name,
        organizationId: result.organization.id,
      },
    };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 1b. Staff Member Signup (For Invited Team Members)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async staffSignup(dto: StaffSignupDto, res: Response) {
    const emailNormalized = dto.email.toLowerCase().trim();

    const user = await this.prisma.user.findUnique({
      where: { email: emailNormalized },
      include: {
        organization: true,
        staffMemberships: true,
      },
    });

    if (!user || user.deletedAt !== null || user.staffMemberships.length === 0) {
      throw new BadRequestException(
        'No staff invitation found for this email address. Please ask your property owner to invite you first.',
      );
    }

    // Sign-up only completes an open invitation. Once the person has joined, this form must not
    // be able to reset their password (that is what Forgot password is for).
    const openInvites = user.staffMemberships.filter((m) => m.status === StaffStatus.INVITED);
    if (openInvites.length === 0) {
      throw new ConflictException('This email already has an account. Sign in, or use Forgot password.');
    }

    // A Super Admin or owner may have blocked this person; signing up must not unblock them.
    if (!user.isActive) {
      throw new UnauthorizedException('This account has been blocked. Ask your property owner.');
    }
    if (user.organization?.subscriptionStatus === 'CANCELLED') {
      throw new UnauthorizedException('Your organization has been suspended. Contact support to restore access.');
    }

    const fullName = dto.name?.trim().replace(/\s+/g, ' ');
    if (!fullName || fullName.length < 2 || fullName.length > 80) {
      throw new BadRequestException('Enter your full name (2 to 80 characters).');
    }

    const passwordHash = await this.passwordService.hashPassword(dto.password);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          fullName,
          phone: dto.phone?.trim() || user.phone,
          approvalStatus: ApprovalStatus.APPROVED,
          lastLoginAt: new Date(),
        },
      }),
      // Only open invitations join; a membership the owner suspended stays suspended.
      this.prisma.staffMember.updateMany({
        where: { userId: user.id, status: StaffStatus.INVITED },
        data: {
          status: StaffStatus.ACTIVE,
          joinedAt: new Date(),
        },
      }),
    ]);

    user.approvalStatus = ApprovalStatus.APPROVED;
    user.fullName = fullName;

    return this.tokenService.generateTokensAndSetCookies(user, res);
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 2. Login (With Status Gate Checks)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async login(dto: LoginDto, res: Response) {
    const emailNormalized = dto.email.toLowerCase().trim();

    const user = await this.prisma.user.findUnique({
      where: { email: emailNormalized },
      include: {
        organization: true,
        owner: true,
      },
    });

    if (!user || user.deletedAt !== null) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await this.passwordService.comparePassword(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Your account has been deactivated or suspended');
    }

    // A Super Admin suspends a tenant by setting its subscription to CANCELLED.
    if (user.role !== UserRole.SUPER_ADMIN && user.organization?.subscriptionStatus === 'CANCELLED') {
      throw new UnauthorizedException('Your organization has been suspended. Contact support to restore access.');
    }

    if (user.approvalStatus === ApprovalStatus.PENDING) {
      if (user.role === UserRole.SUPER_ADMIN) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { approvalStatus: ApprovalStatus.APPROVED },
        });
        user.approvalStatus = ApprovalStatus.APPROVED;
      } else {
        // Check if user is an invited staff member - auto-approve staff
        const staffCount = await this.prisma.staffMember.count({
          where: { userId: user.id },
        });

        if (staffCount > 0) {
          await this.prisma.user.update({
            where: { id: user.id },
            data: { approvalStatus: ApprovalStatus.APPROVED },
          });
          user.approvalStatus = ApprovalStatus.APPROVED;

          // Activate pending staff memberships on login
          await this.prisma.staffMember.updateMany({
            where: { userId: user.id, status: StaffStatus.INVITED },
            data: { status: StaffStatus.ACTIVE, joinedAt: new Date() },
          });
        } else {
          throw new UnauthorizedException(
            'Your account is pending admin approval. Please wait for a Super Admin to review your registration.',
          );
        }
      }
    }

    if (user.approvalStatus === ApprovalStatus.REJECTED) {
      const reason = user.rejectionReason ? `: ${user.rejectionReason}` : '';
      throw new UnauthorizedException(`Your registration request was rejected${reason}`);
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.tokenService.generateTokensAndSetCookies(user, res);
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 3. Refresh Tokens & Logout
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async refreshToken(refreshTokenString: string, res: Response) {
    return this.tokenService.rotateRefreshToken(refreshTokenString, res);
  }

  async logout(userId: string, refreshTokenString: string | undefined, res: Response) {
    await this.tokenService.revokeUserTokens(userId, refreshTokenString, res);
    return { message: 'Logged out successfully. Server session terminated.' };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 4. Forgot & Reset Password
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });

    if (!user || user.deletedAt !== null) {
      return { message: 'If an account exists for this email, password reset instructions have been issued.' };
    }

    const resetToken = this.passwordService.generateResetToken(user.id, user.email);

    return {
      message: 'Password reset code/token generated successfully',
      resetToken,
      expiresIn: '15 minutes',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const payload = this.passwordService.verifyResetToken(dto.token, dto.email);

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException('User not found');
    }

    const newPasswordHash = await this.passwordService.hashPassword(dto.newPassword);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newPasswordHash },
    });

    // Revoke all active refresh tokens for security
    await this.tokenService.revokeUserTokens(user.id);

    return { message: 'Password reset successfully. Please log in with your new password.' };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 5. Account Settings (Change Password & Email)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException('User not found');
    }

    const isValid = await this.passwordService.comparePassword(dto.currentPassword, user.passwordHash);
    if (!isValid) {
      throw new BadRequestException('Incorrect current password');
    }

    const newPasswordHash = await this.passwordService.hashPassword(dto.newPassword);

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newPasswordHash },
    });

    await this.tokenService.revokeUserTokens(userId);

    return { message: 'Password changed successfully' };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { owner: { select: { id: true } } },
    });
    if (!user || user.deletedAt !== null) {
      throw new NotFoundException('User not found');
    }

    const fullName = dto.fullName.trim().replace(/\s+/g, ' ');
    if (fullName.length < 2) {
      throw new BadRequestException('Name must be 2 to 80 characters');
    }
    const phone = dto.phone === undefined ? undefined : dto.phone.trim() || null;

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { fullName, ...(phone !== undefined && { phone }) },
      });
      // Owners show the name from their owner profile; keep both in step.
      if (user.owner) {
        await tx.owner.update({ where: { id: user.owner.id }, data: { fullName } });
      }
    });

    forgetAuthUser(userId);
    return { message: 'Profile saved', fullName, phone: phone ?? user.phone };
  }

  async changeEmail(userId: string, dto: ChangeEmailDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException('User not found');
    }

    const isValid = await this.passwordService.comparePassword(dto.password, user.passwordHash);
    if (!isValid) {
      throw new BadRequestException('Incorrect password');
    }

    const newEmailNormalized = dto.newEmail.toLowerCase().trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: newEmailNormalized },
    });

    if (existingUser && existingUser.id !== userId) {
      throw new ConflictException('This email address is already in use');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { email: newEmailNormalized },
    });

    forgetAuthUser(userId);
    return { message: 'Email address updated successfully', email: newEmailNormalized };
  }
}
