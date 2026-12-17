import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  NotificationType,
  OrganizationRole,
  Prisma,
  TaskStatus,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { EventsGateway } from '../../gateways/events.gateway';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectsService } from '../projects/projects.service';
import { CreateTaskDto, ListTasksQueryDto, UpdateTaskDto } from './dto/task.dto';

const TASK_INCLUDE = {
  assignee: {
    select: { id: true, fullName: true, email: true, avatarUrl: true, jobTitle: true },
  },
  createdBy: {
    select: { id: true, fullName: true, email: true },
  },
  _count: {
    select: { subtasks: true, comments: true, predecessors: true, successors: true },
  },
};

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
    private readonly activityService: ActivityService,
    private readonly notificationsService: NotificationsService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  private async validateAssigneeInOrg(orgId: string, projectId: string, assigneeId: string) {
    const member = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: orgId, userId: assigneeId } },
    });
    if (!member) {
      throw new BadRequestException('Assignee must be a member of the organization');
    }

    // Ensure assignee is also a member of the project so they receive room access
    await this.prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId: assigneeId } },
      update: {},
      create: { projectId, userId: assigneeId, role: 'CONTRIBUTOR' },
    });
  }

  async create(
    orgId: string,
    projectId: string,
    actorId: string,
    orgRole: OrganizationRole,
    dto: CreateTaskDto,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    if (dto.assigneeId) {
      await this.validateAssigneeInOrg(orgId, projectId, dto.assigneeId);
    }

    if (dto.parentTaskId) {
      const parent = await this.prisma.task.findFirst({
        where: { id: dto.parentTaskId, projectId, organizationId: orgId },
      });
      if (!parent) {
        throw new BadRequestException('Parent task not found in this project');
      }
    }

    const maxPos = await this.prisma.task.aggregate({
      where: { projectId, parentTaskId: dto.parentTaskId ?? null },
      _max: { position: true },
    });

    const status = dto.status ?? TaskStatus.TODO;
    const task = await this.prisma.task.create({
      data: {
        organizationId: orgId,
        projectId,
        parentTaskId: dto.parentTaskId ?? null,
        assigneeId: dto.assigneeId ?? null,
        createdById: actorId,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        milestoneTitle: dto.milestoneTitle?.trim() || null,
        priority: dto.priority,
        status,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        estimatedEffortHours: dto.estimatedEffortHours ?? null,
        position: (maxPos._max.position ?? 0) + 1,
        completedAt: status === TaskStatus.COMPLETED ? new Date() : null,
      },
      include: TASK_INCLUDE,
    });

    await this.activityService.record({
      organizationId: orgId,
      projectId,
      taskId: task.id,
      actorId,
      action: dto.parentTaskId ? 'SUBTASK_CREATED' : 'TASK_CREATED',
      entityType: 'TASK',
      entityId: task.id,
      summary: `Created ${dto.parentTaskId ? 'subtask' : 'task'} "${task.title}"`,
    });

    if (task.assigneeId && task.assigneeId !== actorId) {
      await this.notificationsService.create({
        organizationId: orgId,
        projectId,
        userId: task.assigneeId,
        type: NotificationType.TASK_ASSIGNED,
        title: 'New task assigned',
        message: `You were assigned to "${task.title}".`,
        entityType: 'TASK',
        entityId: task.id,
      });
    }

    this.eventsGateway.emitToProject(projectId, 'task:created', task);
    return task;
  }

  async list(
    orgId: string,
    projectId: string,
    actorId: string,
    orgRole: OrganizationRole,
    query: ListTasksQueryDto,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const now = new Date();
    const where: Prisma.TaskWhereInput = {
      organizationId: orgId,
      projectId,
      ...(query.includeSubtasks ? {} : { parentTaskId: null }),
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
      ...(query.overdue
        ? {
            status: { not: TaskStatus.COMPLETED },
            dueDate: { lt: now },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set([
      'createdAt',
      'updatedAt',
      'dueDate',
      'priority',
      'status',
      'title',
      'position',
    ]);
    const sortField = allowedSortFields.has(query.sortBy ?? '') ? query.sortBy! : 'position';
    const orderBy: Prisma.TaskOrderByWithRelationInput = {
      [sortField]: query.sortOrder ?? 'asc',
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        include: {
          ...TASK_INCLUDE,
          subtasks: {
            include: {
              assignee: {
                select: { id: true, fullName: true, email: true, avatarUrl: true },
              },
            },
            orderBy: { position: 'asc' },
          },
          predecessors: {
            include: {
              predecessor: { select: { id: true, title: true, status: true } },
            },
          },
          successors: {
            include: {
              successor: { select: { id: true, title: true, status: true } },
            },
          },
        },
        orderBy,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async getById(
    orgId: string,
    projectId: string,
    taskId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, projectId, organizationId: orgId },
      include: {
        ...TASK_INCLUDE,
        project: { select: { id: true, name: true, status: true } },
        parentTask: { select: { id: true, title: true, status: true } },
        subtasks: {
          include: {
            assignee: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
          },
          orderBy: { position: 'asc' },
        },
        predecessors: {
          include: {
            predecessor: {
              select: { id: true, title: true, status: true, priority: true, dueDate: true },
            },
          },
        },
        successors: {
          include: {
            successor: {
              select: { id: true, title: true, status: true, priority: true, dueDate: true },
            },
          },
        },
        comments: {
          include: {
            author: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found in this project');
    }

    return task;
  }

  async update(
    orgId: string,
    projectId: string,
    taskId: string,
    actorId: string,
    orgRole: OrganizationRole,
    dto: UpdateTaskDto,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, projectId, organizationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Task not found in this project');
    }

    if (dto.assigneeId) {
      await this.validateAssigneeInOrg(orgId, projectId, dto.assigneeId);
    }

    let completedAt = existing.completedAt;
    if (dto.status !== undefined) {
      if (dto.status === TaskStatus.COMPLETED && existing.status !== TaskStatus.COMPLETED) {
        completedAt = new Date();
      } else if (dto.status !== TaskStatus.COMPLETED) {
        completedAt = null;
      }
    }

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.milestoneTitle !== undefined
          ? { milestoneTitle: dto.milestoneTitle?.trim() || null }
          : {}),
        ...(dto.assigneeId !== undefined ? { assigneeId: dto.assigneeId } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.startDate !== undefined
          ? { startDate: dto.startDate ? new Date(dto.startDate) : null }
          : {}),
        ...(dto.dueDate !== undefined ? { dueDate: dto.dueDate ? new Date(dto.dueDate) : null } : {}),
        ...(dto.estimatedEffortHours !== undefined
          ? { estimatedEffortHours: dto.estimatedEffortHours }
          : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        completedAt,
      },
      include: TASK_INCLUDE,
    });

    const action =
      dto.status !== undefined && dto.status !== existing.status
        ? dto.status === TaskStatus.COMPLETED
          ? 'TASK_COMPLETED'
          : 'TASK_STATUS_CHANGED'
        : 'TASK_UPDATED';

    await this.activityService.record({
      organizationId: orgId,
      projectId,
      taskId,
      actorId,
      action,
      entityType: 'TASK',
      entityId: taskId,
      summary:
        dto.status !== undefined && dto.status !== existing.status
          ? `Moved "${updated.title}" from ${existing.status} to ${dto.status}`
          : `Updated task "${updated.title}"`,
    });

    if (
      dto.assigneeId !== undefined &&
      dto.assigneeId !== null &&
      dto.assigneeId !== existing.assigneeId &&
      dto.assigneeId !== actorId
    ) {
      await this.notificationsService.create({
        organizationId: orgId,
        projectId,
        userId: dto.assigneeId,
        type: NotificationType.TASK_ASSIGNED,
        title: 'Task assigned to you',
        message: `You were assigned to "${updated.title}".`,
        entityType: 'TASK',
        entityId: updated.id,
      });
    } else if (updated.assigneeId && updated.assigneeId !== actorId) {
      await this.notificationsService.create({
        organizationId: orgId,
        projectId,
        userId: updated.assigneeId,
        type: NotificationType.TASK_UPDATED,
        title: 'Task updated',
        message: `"${updated.title}" was updated (${updated.status}).`,
        entityType: 'TASK',
        entityId: updated.id,
      });
    }

    this.eventsGateway.emitToProject(projectId, 'task:updated', updated);
    return updated;
  }

  async remove(
    orgId: string,
    projectId: string,
    taskId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, projectId, organizationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Task not found in this project');
    }

    await this.prisma.task.delete({ where: { id: taskId } });

    await this.activityService.record({
      organizationId: orgId,
      projectId,
      actorId,
      action: 'TASK_DELETED',
      entityType: 'TASK',
      entityId: taskId,
      summary: `Deleted task "${existing.title}"`,
    });

    this.eventsGateway.emitToProject(projectId, 'task:deleted', { id: taskId, projectId });
    return { success: true };
  }
}
