import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { Prisma, NotificationType, UserRole, DevicePlatform } from '@prisma/client';
import { EventsGateway } from '../realtime/events.gateway';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  async createNotification(data: {
    organizationId: string;
    title: string;
    message: string;
    type?: NotificationType;
    targetRole?: UserRole;
    targetPropertyId?: string;
    expiresAt?: Date;
    createdByUserId?: string;
  }) {
    const notification = await this.prisma.notification.create({
      data: {
        organizationId: data.organizationId,
        title: data.title,
        message: data.message,
        type: data.type || NotificationType.SYSTEM,
        targetRole: data.targetRole,
        targetPropertyId: data.targetPropertyId,
        expiresAt: data.expiresAt,
        createdByUserId: data.createdByUserId,
      },
    });

    // Emit WebSocket live notification event to connected clients
    if (data.targetPropertyId) {
      this.eventsGateway.emitToProperty(data.targetPropertyId, 'notification_created', {
        id: notification.id,
        title: notification.title,
        message: notification.message,
        type: notification.type,
      });
    } else {
      // Org room only: the old global emit showed one tenant's messages to every tenant.
      this.eventsGateway.emitToOrganization(data.organizationId, 'notification_created', {
        id: notification.id,
        title: notification.title,
        message: notification.message,
        type: notification.type,
      });
    }

    return notification;
  }

  /** The where-clause for notifications one user may see (org, property, role, not expired). */
  private async visibleWhere(userId: string, organizationId: string): Promise<Prisma.NotificationWhereInput | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        staffMemberships: { select: { propertyId: true } },
        owner: { select: { defaultPropertyId: true, ownedProperties: { select: { id: true } } } },
      },
    });
    if (!user) return null;

    const propertyIds = new Set(user.staffMemberships.map((sm) => sm.propertyId));
    if (user.owner?.defaultPropertyId) propertyIds.add(user.owner.defaultPropertyId);
    for (const p of user.owner?.ownedProperties ?? []) propertyIds.add(p.id);

    return {
      organizationId,
      OR: [{ targetPropertyId: { in: [...propertyIds] } }, { targetPropertyId: null }],
      AND: [
        { OR: [{ targetRole: null }, { targetRole: user.role }] },
        { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      ],
    };
  }

  async propertyInOrganization(propertyId: string, organizationId: string) {
    return (await this.prisma.property.count({ where: { id: propertyId, organizationId } })) > 0;
  }

  /** Mark every visible unread notification as read: one insert, not one request per item. */
  async markAllAsRead(userId: string, organizationId: string) {
    const where = await this.visibleWhere(userId, organizationId);
    if (!where) return { marked: 0 };
    const unread = await this.prisma.notification.findMany({
      where: { ...where, reads: { none: { userId } } },
      select: { id: true },
      take: 1000,
    });
    if (unread.length === 0) return { marked: 0 };
    const result = await this.prisma.notificationRead.createMany({
      data: unread.map((n) => ({ notificationId: n.id, userId })),
      skipDuplicates: true,
    });
    return { marked: result.count };
  }

  async getUserNotifications(userId: string, organizationId: string, options: { page?: number; limit?: number } = {}) {
    const { page = 1, limit = 20 } = options;

    // Determine the user's role and associated properties
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        staffMemberships: { select: { propertyId: true } },
        owner: {
          select: {
            id: true,
            defaultPropertyId: true,
            ownedProperties: { select: { id: true } }
          }
        }
      }
    });

    if (!user) return { data: [], total: 0 };

    const propertyIds = user.staffMemberships.map(sm => sm.propertyId);
    if (user.owner?.defaultPropertyId && !propertyIds.includes(user.owner.defaultPropertyId)) {
      propertyIds.push(user.owner.defaultPropertyId);
    }
    if (user.owner?.ownedProperties) {
      for (const p of user.owner.ownedProperties) {
        if (!propertyIds.includes(p.id)) {
          propertyIds.push(p.id);
        }
      }
    }

    // Build the query to fetch targeted notifications or global org notifications
    const where: Prisma.NotificationWhereInput = {
      organizationId,
      OR: [
        // Targeted to specific property the user belongs to
        { targetPropertyId: { in: propertyIds } },
        // Global to org, no property target
        { targetPropertyId: null }
      ],
      // Role targeting
      AND: [
        {
          OR: [
            { targetRole: null },
            { targetRole: user.role }
          ]
        },
        // Exclude expired
        {
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: new Date() } }
          ]
        }
      ]
    };

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Math.min(100, Number(limit) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
        include: {
          reads: {
            where: { userId }
          }
        }
      }),
      this.prisma.notification.count({ where }),
    ]);
    // Unread across all pages, so the bell badge is right even past the first 20.
    const unreadCount = await this.prisma.notification.count({ where: { ...where, reads: { none: { userId } } } });

    // Format output with isRead boolean
    const data = notifications.map(n => {
      const { reads, ...rest } = n;
      return {
        ...rest,
        isRead: reads.length > 0
      };
    });

    return {
      data,
      meta: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / limit),
        unreadCount,
      }
    };
  }

  async markAsRead(notificationId: string, userId: string, organizationId?: string) {
    // Only notifications of the caller's own organization can be marked.
    if (organizationId) {
      const owned = await this.prisma.notification.count({ where: { id: notificationId, organizationId } });
      if (owned === 0) return null;
    }
    // Uses upsert so it's idempotent
    return this.prisma.notificationRead.upsert({
      where: {
        notificationId_userId: { notificationId, userId }
      },
      create: {
        notificationId,
        userId
      },
      update: {
        readAt: new Date()
      }
    });
  }

  async registerDeviceToken(userId: string, pushToken: string, platform: DevicePlatform) {
    const existing = await this.prisma.deviceToken.findFirst({
      where: { userId, pushToken }
    });

    if (existing) {
      return this.prisma.deviceToken.update({
        where: { id: existing.id },
        data: { lastActiveAt: new Date() }
      });
    }

    return this.prisma.deviceToken.create({
      data: {
        userId,
        pushToken,
        platform
      }
    });
  }

  async broadcastAnnouncement(data: {
    title: string;
    message: string;
    type?: NotificationType;
    targetRole?: UserRole | 'ALL';
    organizationId?: string;
    targetPropertyId?: string;
    expiresAt?: Date;
    createdByUserId?: string;
  }) {
    // If targetRole is ALL, set null in DB so it targets all users
    const targetRoleEnum = data.targetRole && data.targetRole !== 'ALL' ? (data.targetRole as UserRole) : null;

    // Get all organizations or target org
    const orgs = data.organizationId
      ? [{ id: data.organizationId }]
      : await this.prisma.organization.findMany({ select: { id: true } });

    const notifications = await Promise.all(
      orgs.map((org) =>
        this.prisma.notification.create({
          data: {
            organizationId: org.id,
            title: data.title,
            message: data.message,
            type: data.type || NotificationType.ANNOUNCEMENT,
            targetRole: targetRoleEnum,
            // A property target only makes sense inside one organization.
            targetPropertyId: data.organizationId ? data.targetPropertyId : undefined,
            expiresAt: data.expiresAt,
            createdByUserId: data.createdByUserId,
          },
        }),
      ),
    );

    const payload = {
      title: data.title,
      message: data.message,
      type: data.type || NotificationType.ANNOUNCEMENT,
      targetRole: data.targetRole || 'ALL',
      createdAt: new Date(),
    };
    if (data.organizationId) this.eventsGateway.emitToOrganization(data.organizationId, 'notification_created', payload);
    else this.eventsGateway.emitGlobal('notification_created', payload);

    // Push plumbing (mobile phase): tokens of the users this announcement targets. Sending is still a stub.
    const deviceTokens = await this.prisma.deviceToken.findMany({
      where: {
        user: {
          ...(data.organizationId ? { organizationId: data.organizationId } : {}),
          ...(targetRoleEnum ? { role: targetRoleEnum } : {}),
          isActive: true,
        },
      },
      take: 1000,
      select: { pushToken: true, platform: true },
    });
    console.log(`[Push Notification Plumbing] Dispatched push payload to ${deviceTokens.length} device tokens.`);

    return {
      success: true,
      broadcastCount: notifications.length,
      deviceTokensPushed: deviceTokens.length,
    };
  }
}

