import { Injectable, NotFoundException } from '@nestjs/common';
import { OrganizationRole, ProjectStatus, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { CreateOrganizationDto, UpdateOrganizationDto } from './dto/organization.dto';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  private slugify(name: string): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    const suffix = Math.random().toString(36).slice(2, 7);
    return `${base || 'org'}-${suffix}`;
  }

  async create(userId: string, dto: CreateOrganizationDto) {
    const slug = this.slugify(dto.name);

    const org = await this.prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: dto.name.trim(),
          slug,
          description: dto.description?.trim() || null,
        },
      });

      await tx.organizationMember.create({
        data: {
          organizationId: created.id,
          userId,
          role: OrganizationRole.OWNER,
        },
      });

      return created;
    });

    await this.activityService.record({
      organizationId: org.id,
      actorId: userId,
      action: 'ORGANIZATION_CREATED',
      entityType: 'ORGANIZATION',
      entityId: org.id,
      summary: `Created organization "${org.name}"`,
    });

    return {
      ...org,
      role: OrganizationRole.OWNER,
    };
  }

  async listForUser(userId: string) {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId },
      include: {
        organization: {
          include: {
            _count: {
              select: { members: true, projects: true },
            },
          },
        },
      },
      orderBy: { joinedAt: 'asc' },
    });

    return memberships.map((m) => ({
      id: m.organization.id,
      name: m.organization.name,
      slug: m.organization.slug,
      description: m.organization.description,
      createdAt: m.organization.createdAt,
      updatedAt: m.organization.updatedAt,
      role: m.role,
      memberCount: m.organization._count.members,
      projectCount: m.organization._count.projects,
    }));
  }

  async getById(orgId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        _count: {
          select: { members: true, projects: true, tasks: true },
        },
      },
    });
    if (!org) {
      throw new NotFoundException('Organization not found');
    }
    return org;
  }

  async update(orgId: string, actorId: string, dto: UpdateOrganizationDto) {
    await this.getById(orgId);
    const updated = await this.prisma.organization.update({
      where: { id: orgId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      actorId,
      action: 'ORGANIZATION_UPDATED',
      entityType: 'ORGANIZATION',
      entityId: orgId,
      summary: `Updated organization settings for "${updated.name}"`,
    });

    return updated;
  }

  async getDashboard(orgId: string) {
    const now = new Date();

    const [projects, tasks, recentActivity] = await Promise.all([
      this.prisma.project.findMany({
        where: { organizationId: orgId, status: { not: ProjectStatus.ARCHIVED } },
        select: {
          id: true,
          name: true,
          status: true,
          priority: true,
          dueDate: true,
          owner: { select: { id: true, fullName: true } },
        },
        orderBy: { dueDate: 'asc' },
      }),
      this.prisma.task.findMany({
        where: { organizationId: orgId, parentTaskId: null },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          projectId: true,
          project: { select: { id: true, name: true } },
          assignee: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.activityLog.findMany({
        where: { organizationId: orgId },
        include: {
          actor: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
          project: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
    const blockedTasks = tasks.filter((t) => t.status === TaskStatus.BLOCKED).length;
    const pendingTasks = totalTasks - completedTasks;
    const overdueTasksList = tasks.filter(
      (t) => t.status !== TaskStatus.COMPLETED && t.dueDate && t.dueDate < now,
    );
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
      .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime())
      .slice(0, 6);

    return {
      stats: {
        totalProjects: projects.length,
        activeProjects: projects.filter((p) => p.status === ProjectStatus.ACTIVE).length,
        totalTasks,
        completedTasks,
        pendingTasks,
        overdueTasks: overdueTasksList.length,
        blockedTasks,
        completionPercentage,
      },
      statusBreakdown,
      upcomingDeadlines,
      projects: projects.slice(0, 6),
      recentActivity,
    };
  }

  async search(orgId: string, query: string) {
    const term = query?.trim();
    if (!term) {
      return { projects: [], tasks: [], members: [] };
    }

    const [projects, tasks, members] = await Promise.all([
      this.prisma.project.findMany({
        where: {
          organizationId: orgId,
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { description: { contains: term, mode: 'insensitive' } },
          ],
        },
        select: { id: true, name: true, status: true, priority: true },
        take: 8,
      }),
      this.prisma.task.findMany({
        where: {
          organizationId: orgId,
          OR: [
            { title: { contains: term, mode: 'insensitive' } },
            { description: { contains: term, mode: 'insensitive' } },
          ],
        },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          projectId: true,
          project: { select: { name: true } },
        },
        take: 10,
      }),
      this.prisma.organizationMember.findMany({
        where: {
          organizationId: orgId,
          user: {
            OR: [
              { fullName: { contains: term, mode: 'insensitive' } },
              { email: { contains: term, mode: 'insensitive' } },
            ],
          },
        },
        include: {
          user: { select: { id: true, fullName: true, email: true, jobTitle: true } },
        },
        take: 6,
      }),
    ]);

    return {
      projects,
      tasks,
      members: members.map((m) => ({ ...m.user, role: m.role })),
    };
  }
}
