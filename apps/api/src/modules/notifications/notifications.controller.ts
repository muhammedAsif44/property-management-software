import { Controller, Get, Post, Body, Param, Query, UseGuards, BadRequestException } from '@nestjs/common';

import { NotificationsService } from './notifications.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { NotificationType, UserRole, DevicePlatform } from '@prisma/client';

/** Optional ISO date; must be valid and in the future. */
function parseExpiry(value?: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new BadRequestException('expiresAt is not a valid date.');
  if (date.getTime() <= Date.now()) throw new BadRequestException('expiresAt must be in the future.');
  return date;
}

@Controller({ version: '1' })
@UseGuards(JwtAuthGuard, RolesGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  // Org-scoped: the organizationId comes from the caller's token, so owners and managers can only notify their own organization.
  @Post('admin/notifications')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.MANAGER)
  async createNotification(
    @CurrentUser() user: any,
    @Body() dto: {
      title: string;
      message: string;
      type?: NotificationType;
      targetRole?: UserRole;
      targetPropertyId?: string;
      expiresAt?: string;
    },
  ) {
    if (!dto?.title?.trim() || !dto?.message?.trim()) {
      throw new BadRequestException('Title and message are required.');
    }
    if (dto.targetPropertyId) {
      // Owners and managers may only target their own organization's properties.
      const ok = await this.notificationsService.propertyInOrganization(dto.targetPropertyId, user.organizationId);
      if (!ok) throw new BadRequestException('That property is not in your organization.');
    }
    return this.notificationsService.createNotification({
      organizationId: user.organizationId,
      title: dto.title.trim().slice(0, 100),
      message: dto.message.trim().slice(0, 500),
      type: dto.type,
      targetRole: dto.targetRole,
      targetPropertyId: dto.targetPropertyId,
      expiresAt: parseExpiry(dto.expiresAt),
      createdByUserId: user.id,
    });
  }

  @Get('notifications')
  async getUserNotifications(
    @CurrentUser() user: any,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.notificationsService.getUserNotifications(user.id, user.organizationId, { page, limit });
  }

  @Post('notifications/:id/read')
  async markAsRead(
    @CurrentUser() user: any,
    @Param('id') id: string,
  ) {
    await this.notificationsService.markAsRead(id, user.id, user.organizationId);
    return { success: true };
  }

  @Post('notifications/read-all')
  async markAllAsRead(@CurrentUser() user: any) {
    return this.notificationsService.markAllAsRead(user.id, user.organizationId);
  }

  // Platform-wide: can target any or every organization, so Super Admin only.
  @Post('admin/notifications/broadcast')
  @Roles(UserRole.SUPER_ADMIN)
  async broadcastAnnouncement(
    @CurrentUser() user: any,
    @Body() dto: {
      title: string;
      message: string;
      type?: NotificationType;
      targetRole?: UserRole | 'ALL';
      organizationId?: string;
      targetPropertyId?: string;
      expiresAt?: string;
    },
  ) {
    if (!dto?.title?.trim() || !dto?.message?.trim()) {
      throw new BadRequestException('Title and message are required.');
    }
    return this.notificationsService.broadcastAnnouncement({
      title: dto.title.trim().slice(0, 100),
      message: dto.message.trim().slice(0, 500),
      type: dto.type,
      targetRole: dto.targetRole,
      organizationId: dto.organizationId,
      targetPropertyId: dto.targetPropertyId,
      expiresAt: parseExpiry(dto.expiresAt),
      createdByUserId: user.id,
    });
  }

  @Post('notifications/device-tokens')
  async registerDeviceToken(
    @CurrentUser() user: any,
    @Body() dto: { pushToken: string; platform: DevicePlatform },
  ) {
    await this.notificationsService.registerDeviceToken(user.id, dto.pushToken, dto.platform);
    return { success: true };
  }
}

