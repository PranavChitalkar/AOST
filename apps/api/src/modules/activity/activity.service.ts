import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

export interface RecordActivityParams {
  organizationId: string;
  projectId?: string | null;
  taskId?: string | null;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  async record(params: RecordActivityParams) {
    return this.prisma.activityLog.create({
      data: {
        organizationId: params.organizationId,
        projectId: params.projectId ?? null,
        taskId: params.taskId ?? null,
        actorId: params.actorId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        summary: params.summary,
        metadata: params.metadata ?? Prisma.JsonNull,
      },
      include: {
        actor: {
          select: { id: true, fullName: true, email: true, avatarUrl: true },
        },
        project: {
          select: { id: true, name: true },
        },
      },
    });
  }

  async listOrganizationActivity(organizationId: string, page = 1, pageSize = 25, projectId?: string) {
    const where: Prisma.ActivityLogWhereInput = {
      organizationId,
      ...(projectId ? { projectId } : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.activityLog.findMany({
        where,
        include: {
          actor: {
            select: { id: true, fullName: true, email: true, avatarUrl: true },
          },
          project: {
            select: { id: true, name: true },
          },
          task: {
            select: { id: true, title: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.activityLog.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }
}
