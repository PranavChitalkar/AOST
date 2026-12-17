import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationRole, Prisma, ProjectStatus, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import {
  AddProjectMemberDto,
  CreateProjectDto,
  ListProjectsQueryDto,
  UpdateProjectDto,
} from './dto/project.dto';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  async ensureProjectAccess(
    orgId: string,
    projectId: string,
    userId: string,
    orgRole?: OrganizationRole,
  ) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, organizationId: orgId },
      include: {
        owner: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
        members: {
          include: {
            user: {
              select: { id: true, fullName: true, email: true, jobTitle: true, avatarUrl: true },
            },
          },
        },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found in this organization');
    }

    if (orgRole === OrganizationRole.MEMBER) {
      const isProjectMember =
        project.ownerId === userId || project.members.some((m) => m.userId === userId);
      if (!isProjectMember) {
        throw new ForbiddenException('You are not assigned to this project');
      }
    }

    return project;
  }

  async create(orgId: string, actorId: string, dto: CreateProjectDto) {
    const memberIdSet = new Set<string>([actorId, ...(dto.memberIds ?? [])]);
    const validMembers = await this.prisma.organizationMember.findMany({
      where: { organizationId: orgId, userId: { in: Array.from(memberIdSet) } },
      select: { userId: true },
    });

    const validUserIds = new Set(validMembers.map((m) => m.userId));
    for (const id of memberIdSet) {
      if (!validUserIds.has(id)) {
        throw new BadRequestException(`User ${id} is not a member of this organization`);
      }
    }

    const project = await this.prisma.project.create({
      data: {
        organizationId: orgId,
        ownerId: actorId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        status: dto.status ?? ProjectStatus.PLANNED,
        priority: dto.priority,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        members: {
          create: Array.from(validUserIds).map((uid) => ({
            userId: uid,
            role: uid === actorId ? 'LEAD' : 'CONTRIBUTOR',
          })),
        },
      },
      include: {
        owner: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
        members: {
          include: {
            user: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
          },
        },
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      projectId: project.id,
      actorId,
      action: 'PROJECT_CREATED',
      entityType: 'PROJECT',
      entityId: project.id,
      summary: `Created project "${project.name}"`,
    });

    return project;
  }

  async list(
    orgId: string,
    userId: string,
    orgRole: OrganizationRole,
    query: ListProjectsQueryDto,
  ) {
    const where: Prisma.ProjectWhereInput = {
      organizationId: orgId,
      ...(query.status
        ? { status: query.status }
        : query.includeArchived
          ? {}
          : { status: { not: ProjectStatus.ARCHIVED } }),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(orgRole === OrganizationRole.MEMBER
        ? {
            OR: [{ ownerId: userId }, { members: { some: { userId } } }],
          }
        : {}),
    };

    const [projects, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        include: {
          owner: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
          _count: { select: { members: true } },
          tasks: {
            where: { parentTaskId: null },
            select: { id: true, status: true, dueDate: true },
          },
        },
        orderBy: { updatedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.project.count({ where }),
    ]);

    const now = new Date();
    const items = projects.map(({ tasks, ...project }) => {
      const totalTasks = tasks.length;
      const completedTasks = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
      const overdueTasks = tasks.filter(
        (t) => t.status !== TaskStatus.COMPLETED && t.dueDate && t.dueDate < now,
      ).length;
      return {
        ...project,
        stats: {
          totalTasks,
          completedTasks,
          pendingTasks: totalTasks - completedTasks,
          overdueTasks,
          completionPercentage: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        },
      };
    });

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async getById(orgId: string, projectId: string, userId: string, orgRole: OrganizationRole) {
    const project = await this.ensureProjectAccess(orgId, projectId, userId, orgRole);
    const dashboard = await this.computeDashboardStats(orgId, projectId);
    return {
      ...project,
      stats: dashboard.stats,
    };
  }

  async computeDashboardStats(orgId: string, projectId: string) {
    const now = new Date();
    const [tasks, recentActivity] = await Promise.all([
      this.prisma.task.findMany({
        where: { organizationId: orgId, projectId, parentTaskId: null },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          assignee: { select: { id: true, fullName: true, avatarUrl: true } },
        },
        orderBy: { dueDate: 'asc' },
      }),
      this.prisma.activityLog.findMany({
        where: { organizationId: orgId, projectId },
        include: {
          actor: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 12,
      }),
    ]);

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
    const blockedTasks = tasks.filter((t) => t.status === TaskStatus.BLOCKED).length;
    const pendingTasks = totalTasks - completedTasks;
    const overdueTasks = tasks.filter(
      (t) => t.status !== TaskStatus.COMPLETED && t.dueDate && t.dueDate < now,
    ).length;

    const completionPercentage =
      totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const statusBreakdown = [
      { status: 'TODO', count: tasks.filter((t) => t.status === TaskStatus.TODO).length },
      { status: 'IN_PROGRESS', count: tasks.filter((t) => t.status === TaskStatus.IN_PROGRESS).length },
      { status: 'IN_REVIEW', count: tasks.filter((t) => t.status === TaskStatus.IN_REVIEW).length },
      { status: 'BLOCKED', count: blockedTasks },
      { status: 'COMPLETED', count: completedTasks },
    ];

    const upcomingDeadlines = tasks
      .filter((t) => t.status !== TaskStatus.COMPLETED && t.dueDate)
      .slice(0, 8);

    return {
      stats: {
        totalTasks,
        completedTasks,
        pendingTasks,
        overdueTasks,
        blockedTasks,
        completionPercentage,
      },
      statusBreakdown,
      upcomingDeadlines,
      recentActivity,
    };
  }

  async getDashboard(orgId: string, projectId: string, userId: string, orgRole: OrganizationRole) {
    const project = await this.ensureProjectAccess(orgId, projectId, userId, orgRole);
    const data = await this.computeDashboardStats(orgId, projectId);
    return {
      project,
      ...data,
    };
  }

  async update(
    orgId: string,
    projectId: string,
    actorId: string,
    orgRole: OrganizationRole,
    dto: UpdateProjectDto,
  ) {
    await this.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    if (dto.ownerId) {
      const orgMember = await this.prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId: orgId, userId: dto.ownerId } },
      });
      if (!orgMember) {
        throw new BadRequestException('Project owner must be a member of the organization');
      }
    }

    const updated = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.ownerId !== undefined ? { ownerId: dto.ownerId } : {}),
        ...(dto.startDate !== undefined
          ? { startDate: dto.startDate ? new Date(dto.startDate) : null }
          : {}),
        ...(dto.dueDate !== undefined ? { dueDate: dto.dueDate ? new Date(dto.dueDate) : null } : {}),
      },
      include: {
        owner: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
        members: {
          include: {
            user: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
          },
        },
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      projectId,
      actorId,
      action: 'PROJECT_UPDATED',
      entityType: 'PROJECT',
      entityId: projectId,
      summary: `Updated project "${updated.name}"`,
    });

    return updated;
  }

  async archive(orgId: string, projectId: string, actorId: string, orgRole: OrganizationRole) {
    const project = await this.ensureProjectAccess(orgId, projectId, actorId, orgRole);
    const archived = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        status: ProjectStatus.ARCHIVED,
        archivedAt: new Date(),
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      projectId,
      actorId,
      action: 'PROJECT_ARCHIVED',
      entityType: 'PROJECT',
      entityId: projectId,
      summary: `Archived project "${project.name}"`,
    });

    return archived;
  }

  async remove(orgId: string, projectId: string, actorId: string, orgRole: OrganizationRole) {
    const project = await this.ensureProjectAccess(orgId, projectId, actorId, orgRole);
    await this.prisma.project.delete({ where: { id: projectId } });
    await this.activityService.record({
      organizationId: orgId,
      actorId,
      action: 'PROJECT_DELETED',
      entityType: 'PROJECT',
      entityId: projectId,
      summary: `Deleted project "${project.name}"`,
    });
    return { success: true };
  }

  async addMember(
    orgId: string,
    projectId: string,
    actorId: string,
    orgRole: OrganizationRole,
    dto: AddProjectMemberDto,
  ) {
    await this.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const orgMember = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: orgId, userId: dto.userId } },
      include: { user: { select: { id: true, fullName: true } } },
    });
    if (!orgMember) {
      throw new BadRequestException('User must belong to the organization before joining a project');
    }

    const member = await this.prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId: dto.userId } },
      update: { role: dto.role ?? 'CONTRIBUTOR' },
      create: { projectId, userId: dto.userId, role: dto.role ?? 'CONTRIBUTOR' },
      include: {
        user: { select: { id: true, fullName: true, email: true, jobTitle: true, avatarUrl: true } },
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      projectId,
      actorId,
      action: 'PROJECT_MEMBER_ADDED',
      entityType: 'PROJECT_MEMBER',
      entityId: member.id,
      summary: `Added ${orgMember.user.fullName} to project`,
    });

    return member;
  }

  async removeMember(
    orgId: string,
    projectId: string,
    memberUserId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ) {
    const project = await this.ensureProjectAccess(orgId, projectId, actorId, orgRole);
    if (project.ownerId === memberUserId) {
      throw new BadRequestException('Cannot remove the project owner from project members');
    }

    await this.prisma.projectMember.deleteMany({
      where: { projectId, userId: memberUserId },
    });

    return { success: true };
  }
}
