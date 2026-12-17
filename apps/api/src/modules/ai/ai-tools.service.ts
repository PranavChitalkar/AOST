import { Injectable } from '@nestjs/common';
import { OrganizationRole, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ProjectsService } from '../projects/projects.service';

@Injectable()
export class AiToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
  ) {}

  async getAuthorizedProjectSnapshot(
    orgId: string,
    projectId: string,
    userId: string,
    orgRole: OrganizationRole,
  ) {
    const project = await this.projectsService.ensureProjectAccess(orgId, projectId, userId, orgRole);
    const now = new Date();

    const [tasks, dependencies] = await Promise.all([
      this.prisma.task.findMany({
        where: { organizationId: orgId, projectId },
        include: {
          assignee: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: [{ parentTaskId: 'asc' }, { position: 'asc' }],
      }),
      this.prisma.taskDependency.findMany({
        where: { organizationId: orgId, projectId },
        select: { id: true, predecessorId: true, successorId: true },
      }),
    ]);

    const topLevelTasks = tasks.filter((t) => !t.parentTaskId);
    const completedTasks = topLevelTasks.filter((t) => t.status === TaskStatus.COMPLETED);
    const blockedTasks = topLevelTasks.filter((t) => t.status === TaskStatus.BLOCKED);
    const overdueTasks = topLevelTasks.filter(
      (t) => t.status !== TaskStatus.COMPLETED && t.dueDate && t.dueDate < now,
    );
    const pendingTasks = topLevelTasks.filter((t) => t.status !== TaskStatus.COMPLETED);
    const completionPercentage =
      topLevelTasks.length > 0
        ? Math.round((completedTasks.length / topLevelTasks.length) * 100)
        : 0;

    return {
      project: {
        id: project.id,
        name: project.name,
        description: project.description,
        status: project.status,
        priority: project.priority,
        startDate: project.startDate,
        dueDate: project.dueDate,
        owner: project.owner,
        members: project.members.map((m) => ({
          id: m.user.id,
          fullName: m.user.fullName,
          email: m.user.email,
          role: m.role,
        })),
      },
      stats: {
        totalTasks: topLevelTasks.length,
        completedTasks: completedTasks.length,
        pendingTasks: pendingTasks.length,
        blockedTasks: blockedTasks.length,
        overdueTasks: overdueTasks.length,
        completionPercentage,
      },
      tasks: topLevelTasks,
      subtasksCount: tasks.length - topLevelTasks.length,
      overdueTasks,
      blockedTasks,
      dependencies,
    };
  }
}
