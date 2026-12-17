import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { EventsGateway } from '../../gateways/events.gateway';

export interface CreateNotificationParams {
  organizationId: string;
  projectId?: string | null;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  async create(params: CreateNotificationParams) {
    const notification = await this.prisma.notification.create({
      data: {
        organizationId: params.organizationId,
        projectId: params.projectId ?? null,
        userId: params.userId,
        type: params.type,
        title: params.title,
        message: params.message,
        entityType: params.entityType ?? null,
        entityId: params.entityId ?? null,
      },
    });

    this.eventsGateway.emitToUser(params.userId, 'notification:new', notification);
    return notification;
  }

  async listForUser(
    userId: string,
    options: { organizationId?: string; unreadOnly?: boolean; page?: number; pageSize?: number } = {},
  ) {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 30;
    const where = {
      userId,
      ...(options.organizationId ? { organizationId: options.organizationId } : {}),
      ...(options.unreadOnly ? { isRead: false } : {}),
    };

    const [items, total, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({
        where: {
          userId,
          isRead: false,
          ...(options.organizationId ? { organizationId: options.organizationId } : {}),
        },
      }),
    ]);

    return {
      items,
      total,
      unreadCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getUnreadCount(userId: string, organizationId?: string) {
    const count = await this.prisma.notification.count({
      where: {
        userId,
        isRead: false,
        ...(organizationId ? { organizationId } : {}),
      },
    });
    return { unreadCount: count };
  }

  async markAsRead(userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllAsRead(userId: string, organizationId?: string) {
    const result = await this.prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
        ...(organizationId ? { organizationId } : {}),
      },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: result.count };
  }

  async syncDeadlineNotificationsForUser(userId: string, organizationId: string) {
    const now = new Date();
    const soon = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const recentCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const tasks = await this.prisma.task.findMany({
      where: {
        organizationId,
        assigneeId: userId,
        status: { not: TaskStatus.COMPLETED },
        dueDate: { not: null, lte: soon },
      },
      select: { id: true, projectId: true, title: true, dueDate: true },
    });

    for (const task of tasks) {
      if (!task.dueDate) continue;
      const isOverdue = task.dueDate < now;
      const type = isOverdue
        ? NotificationType.TASK_OVERDUE
        : NotificationType.TASK_DEADLINE_APPROACHING;

      const alreadySent = await this.prisma.notification.findFirst({
        where: {
          userId,
          organizationId,
          entityId: task.id,
          type,
          createdAt: { gte: recentCutoff },
        },
      });

      if (!alreadySent) {
        await this.create({
          organizationId,
          projectId: task.projectId,
          userId,
          type,
          title: isOverdue ? 'Task overdue' : 'Task deadline approaching',
          message: isOverdue
            ? `"${task.title}" has passed its due date.`
            : `"${task.title}" is due within 48 hours.`,
          entityType: 'TASK',
          entityId: task.id,
        });
      }
    }
  }
}
