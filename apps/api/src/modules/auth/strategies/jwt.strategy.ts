import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../../database/prisma.service';
import { getCachedAuthUser, setCachedAuthUser } from './auth-user-cache';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  organizationId: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (request: Request) => {
          return request?.cookies?.access_token || null;
        },
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_ACCESS_SECRET') || 'orvyn_access_super_secret_key_2026_x89a',
    });
  }

  async validate(payload: JwtPayload) {
    // Checks below already passed for this user within the last few seconds.
    const cached = getCachedAuthUser<Record<string, unknown>>(payload.sub);
    if (cached) return cached;

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        approvalStatus: true,
        rejectionReason: true,
        isActive: true,
        deletedAt: true,
        organizationId: true,
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
            subscriptionStatus: true,
          },
        },
        owner: {
          select: {
            id: true,
            fullName: true,
            whatsappNumber: true,
          },
        },
      },
    });

    if (!user || user.deletedAt !== null) {
      throw new UnauthorizedException('User account has been removed or does not exist');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Your account has been deactivated or suspended');
    }

    // Suspended tenant (CANCELLED): existing access tokens stop working immediately.
    if (user.role !== 'SUPER_ADMIN' && user.organization?.subscriptionStatus === 'CANCELLED') {
      throw new UnauthorizedException('Your organization has been suspended. Contact support to restore access.');
    }

    if (user.approvalStatus === 'PENDING') {
      throw new UnauthorizedException('Your account is pending admin approval. Please wait for a Super Admin to review your application.');
    }

    if (user.approvalStatus === 'REJECTED') {
      const reason = user.rejectionReason ? `: ${user.rejectionReason}` : '';
      throw new UnauthorizedException(`Your registration request was rejected${reason}`);
    }

    const authUser = {
      ...user,
      fullName: user.owner?.fullName || user.fullName || user.email,
      // Staff invited by email only have no name yet; the web app asks for one after sign-in.
      needsName: !user.owner?.fullName && !user.fullName,
      organizationName: user.organization?.name || '',
    };
    setCachedAuthUser(user.id, authUser);
    return authUser;
  }
}
