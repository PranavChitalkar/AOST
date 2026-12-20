import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../database/prisma.service';
import { MetricsService } from '../modules/metrics/metrics.service';

interface SocketUser {
  id: string;
  email: string;
  fullName: string;
}

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
  namespace: '/',
})
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(EventsGateway.name);
  // Map of projectId -> Map of userId -> user summary
  private readonly projectPresence = new Map<string, Map<string, SocketUser>>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly metricsService: MetricsService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const rawToken =
        (client.handshake.auth?.token as string | undefined) ||
        (client.handshake.headers?.authorization as string | undefined)?.replace(/^Bearer\s+/i, '');

      if (!rawToken) {
        client.disconnect(true);
        return;
      }

      const accessSecret = this.configService.get<string>('jwt.accessSecret')!;
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        email: string;
        type: string;
      }>(rawToken, { secret: accessSecret });

      if (payload.type !== 'access') {
        client.disconnect(true);
        return;
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, fullName: true, isActive: true },
      });

      if (!user || !user.isActive) {
        client.disconnect(true);
        return;
      }

      client.data.user = {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
      } satisfies SocketUser;
      client.data.joinedProjects = new Set<string>();

      // Personal room for direct user notifications
      await client.join(`user:${user.id}`);
      this.metricsService.activeWebsocketConnections.inc();
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    const user: SocketUser | undefined = client.data.user;
    if (user) {
      this.metricsService.activeWebsocketConnections.dec();
    }
    const joinedProjects: Set<string> | undefined = client.data.joinedProjects;
    if (!user || !joinedProjects) return;

    for (const projectId of joinedProjects) {
      this.removePresence(projectId, user.id);
      this.broadcastPresence(projectId);
    }
  }

  @SubscribeMessage('join:project')
  async handleJoinProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { projectId: string },
  ) {
    const user: SocketUser | undefined = client.data.user;
    if (!user) {
      throw new WsException('Unauthorized socket connection');
    }
    if (!payload?.projectId) {
      throw new WsException('projectId is required');
    }

    const project = await this.prisma.project.findUnique({
      where: { id: payload.projectId },
      select: { id: true, organizationId: true },
    });

    if (!project) {
      throw new WsException('Project not found');
    }

    // Verify both organization membership and project membership (or org admin/owner/PM)
    const [orgMember, projectMember] = await Promise.all([
      this.prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId: project.organizationId,
            userId: user.id,
          },
        },
      }),
      this.prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project.id,
            userId: user.id,
          },
        },
      }),
    ]);

    if (!orgMember || (!projectMember && orgMember.role === 'MEMBER')) {
      throw new WsException('Forbidden: You are not a member of this project');
    }

    await client.join(`project:${project.id}`);
    (client.data.joinedProjects as Set<string>).add(project.id);
    this.addPresence(project.id, user);
    this.broadcastPresence(project.id);

    return {
      joined: project.id,
      onlineUsers: this.getPresenceList(project.id),
    };
  }

  @SubscribeMessage('leave:project')
  async handleLeaveProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { projectId: string },
  ) {
    const user: SocketUser | undefined = client.data.user;
    if (!user || !payload?.projectId) return;

    await client.leave(`project:${payload.projectId}`);
    (client.data.joinedProjects as Set<string>)?.delete(payload.projectId);
    this.removePresence(payload.projectId, user.id);
    this.broadcastPresence(payload.projectId);
  }

  emitToProject(projectId: string, event: string, data: unknown) {
    if (!this.server) return;
    this.server.to(`project:${projectId}`).emit(event, data);
  }

  emitToUser(userId: string, event: string, data: unknown) {
    if (!this.server) return;
    this.server.to(`user:${userId}`).emit(event, data);
  }

  private addPresence(projectId: string, user: SocketUser) {
    if (!this.projectPresence.has(projectId)) {
      this.projectPresence.set(projectId, new Map());
    }
    this.projectPresence.get(projectId)!.set(user.id, user);
  }

  private removePresence(projectId: string, userId: string) {
    const map = this.projectPresence.get(projectId);
    if (!map) return;
    map.delete(userId);
    if (map.size === 0) {
      this.projectPresence.delete(projectId);
    }
  }

  private getPresenceList(projectId: string): SocketUser[] {
    return Array.from(this.projectPresence.get(projectId)?.values() ?? []);
  }

  private broadcastPresence(projectId: string) {
    if (!this.server) return;
    this.server.to(`project:${projectId}`).emit('presence:update', {
      projectId,
      onlineUsers: this.getPresenceList(projectId),
    });
  }
}
