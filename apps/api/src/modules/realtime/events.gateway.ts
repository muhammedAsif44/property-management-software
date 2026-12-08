import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';

/** Same allow-list as the HTTP CORS config in main.ts, read at request time (after .env is loaded). */
function allowedOrigins(): string[] {
  return (
    process.env.CORS_ORIGINS?.split(',') || [
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:5173',
    ]
  ).map((o) => o.trim());
}

/** Minimal Cookie header parser: avoids adding a dependency for one value. */
function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

interface SocketUser {
  id: string;
  role: string;
  organizationId: string;
}

@Injectable()
@WebSocketGateway({
  cors: {
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) =>
      cb(null, !origin || allowedOrigins().includes(origin)),
    credentials: true,
  },
  namespace: '/realtime',
})
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(EventsGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Authenticate every socket with the same access token the HTTP API uses
   * (the httpOnly `access_token` cookie, or `auth.token` in the handshake).
   * Unauthenticated sockets are disconnected.
   */
  handleConnection(client: Socket) {
    // The client may emit join_property right after 'connect', before this async check ends,
    // so message handlers await this promise instead of reading client.data.user directly.
    client.data.authReady = this.authenticate(client);
  }

  private async authenticate(client: Socket): Promise<SocketUser | null> {
    try {
      const token =
        (client.handshake.auth as { token?: string } | undefined)?.token ||
        readCookie(client.handshake.headers.cookie, 'access_token');

      if (!token) throw new Error('missing token');

      const payload = await this.jwtService.verifyAsync<{ sub: string }>(token, {
        secret:
          this.configService.get<string>('JWT_ACCESS_SECRET') ||
          'orvyn_access_super_secret_key_2026_x89a',
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          role: true,
          organizationId: true,
          isActive: true,
          deletedAt: true,
          organization: { select: { subscriptionStatus: true } },
        },
      });

      if (!user || !user.isActive || user.deletedAt !== null) throw new Error('inactive user');
      if (user.role !== 'SUPER_ADMIN' && user.organization?.subscriptionStatus === 'CANCELLED') {
        throw new Error('organization suspended');
      }

      const socketUser: SocketUser = {
        id: user.id,
        role: user.role,
        organizationId: user.organizationId,
      };
      // Organization room: org-wide notifications reach only this tenant's sockets.
      client.join(`org:${user.organizationId}`);
      this.logger.log(`⚡ Real-time client connected: ${client.id}`);
      return socketUser;
    } catch (err) {
      this.logger.warn(`Rejected socket ${client.id}: ${(err as Error).message}`);
      client.disconnect(true);
      return null;
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`⚡ Real-time client disconnected: ${client.id}`);
  }

  @SubscribeMessage('join_property')
  async handleJoinProperty(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { propertyId: string },
  ) {
    const user = await (client.data.authReady as Promise<SocketUser | null> | undefined);
    if (!user) {
      return { status: 'error', message: 'Not authenticated' };
    }
    if (!data?.propertyId) {
      return { status: 'error', message: 'Missing propertyId' };
    }

    // Tenant isolation: only join rooms for properties in the caller's organization.
    if (user.role !== 'SUPER_ADMIN') {
      const property = await this.prisma.property.findFirst({
        where: { id: data.propertyId, organizationId: user.organizationId },
        select: { id: true },
      });
      if (!property) {
        return { status: 'error', message: 'Access denied for this property' };
      }
    }

    const room = `property:${data.propertyId}`;
    client.join(room);
    this.logger.log(`📡 Socket ${client.id} subscribed to live updates for property: ${data.propertyId}`);
    return { status: 'joined', room };
  }

  @SubscribeMessage('leave_property')
  handleLeaveProperty(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { propertyId: string },
  ) {
    if (data?.propertyId) {
      const room = `property:${data.propertyId}`;
      client.leave(room);
      this.logger.log(`👋 Socket ${client.id} unsubscribed from property: ${data.propertyId}`);
      return { status: 'left', room };
    }
  }

  /**
   * Broadcast live event to all connected staff in a specific property
   */
  emitToProperty(propertyId: string, event: string, payload: any) {
    const room = `property:${propertyId}`;
    if (this.server) {
      this.server.to(room).emit(event, payload);
      this.logger.log(`🔔 Live event '${event}' emitted to property room '${room}'`);
    }
  }

  /** Send an event to every connected user of one organization. */
  emitToOrganization(organizationId: string, event: string, payload: any) {
    if (this.server) {
      this.server.to(`org:${organizationId}`).emit(event, payload);
    }
  }

  /**
   * Broadcast platform-wide event (e.g. Super Admin alerts or backup updates)
   */
  emitGlobal(event: string, payload: any) {
    if (this.server) {
      this.server.emit(event, payload);
      this.logger.log(`🌐 Live event '${event}' emitted globally`);
    }
  }
}
