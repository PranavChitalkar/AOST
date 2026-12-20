import { Injectable } from '@nestjs/common';
import { ApprovalStatus, ProjectStatus, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOrganizationAnalytics(orgId: string) {
    const now = new Date();
    const fourteenDaysAgo = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);

    const [projects, tasks, members, approvals] = await Promise.all([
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
      }),
      this.prisma.task.findMany({
        where: { organizationId: orgId, parentTaskId: null },
        select: {
          id: true,
          projectId: true,
          assigneeId: true,
          status: true,
          priority: true,
          dueDate: true,
          estimatedEffortHours: true,
          completedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.organizationMember.findMany({
        where: { organizationId: orgId },
        include: {
          user: { select: { id: true, fullName: true, email: true, jobTitle: true } },
        },
      }),
      this.prisma.approvalRequest.findMany({
        where: { organizationId: orgId },
        select: { id: true, status: true, createdAt: true, decidedAt: true },
      }),
    ]);

    // 1. 14-day throughput / velocity trend
    const dayBuckets = new Map<string, { date: string; created: number; completed: number }>();
    for (let i = 0; i < 14; i++) {
      const d = new Date(fourteenDaysAgo.getTime() + i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dayBuckets.set(key, { date: key.slice(5), created: 0, completed: 0 });
    }
    for (const t of tasks) {
      const cKey = t.createdAt.toISOString().slice(0, 10);
      if (dayBuckets.has(cKey)) {
        dayBuckets.get(cKey)!.created++;
      }
      if (t.completedAt) {
        const compKey = t.completedAt.toISOString().slice(0, 10);
        if (dayBuckets.has(compKey)) {
          dayBuckets.get(compKey)!.completed++;
        }
      }
    }

    // 2. Team workload distribution
    const workloadByMember = members.map((m) => {
      const assigned = tasks.filter((t) => t.assigneeId === m.userId);
      const completed = assigned.filter((t) => t.status === TaskStatus.COMPLETED).length;
      const overdue = assigned.filter(
        (t) => t.status !== TaskStatus.COMPLETED && t.dueDate && t.dueDate < now,
      ).length;
      const blocked = assigned.filter((t) => t.status === TaskStatus.BLOCKED).length;
      const estimatedHours = assigned.reduce(
        (sum, t) => sum + (t.estimatedEffortHours ?? 0),
        0,
      );

      return {
        userId: m.userId,
        fullName: m.user.fullName,
        jobTitle: m.user.jobTitle ?? m.role,
        role: m.role,
        assignedCount: assigned.length,
        completedCount: completed,
        openCount: assigned.length - completed,
        overdueCount: overdue,
        blockedCount: blocked,
        estimatedHours: Number(estimatedHours.toFixed(1)),
      };
    });

    // 3. Project health scorecards
    const projectHealth = projects.map((p) => {
      const pTasks = tasks.filter((t) => t.projectId === p.id);
      const total = pTasks.length;
      const completed = pTasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
      const overdue = pTasks.filter(
        (t) => t.status !== TaskStatus.COMPLETED && t.dueDate && t.dueDate < now,
      ).length;
      const blocked = pTasks.filter((t) => t.status === TaskStatus.BLOCKED).length;
      const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

      const health: 'HEALTHY' | 'AT_RISK' | 'CRITICAL' =
        overdue >= 2 || blocked >= 2 ? 'CRITICAL' : overdue >= 1 || blocked >= 1 ? 'AT_RISK' : 'HEALTHY';

      return {
        projectId: p.id,
        name: p.name,
        status: p.status,
        priority: p.priority,
        ownerName: p.owner.fullName,
        totalTasks: total,
        completedTasks: completed,
        overdueTasks: overdue,
        blockedTasks: blocked,
        completionPercentage: completionPct,
        health,
      };
    });

    // 4. Approval workflow metrics
    const decidedApprovals = approvals.filter((a) => a.decidedAt);
    const avgDecisionHours =
      decidedApprovals.length > 0
        ? Number(
            (
              decidedApprovals.reduce(
                (sum, a) => sum + (a.decidedAt!.getTime() - a.createdAt.getTime()) / 3600000,
                0,
              ) / decidedApprovals.length
            ).toFixed(1),
          )
        : 0;

    return {
      summary: {
        totalMembers: members.length,
        totalProjects: projects.length,
        totalTasks: tasks.length,
        completedTasks: tasks.filter((t) => t.status === TaskStatus.COMPLETED).length,
        overdueTasks: tasks.filter(
          (t) => t.status !== TaskStatus.COMPLETED && t.dueDate && t.dueDate < now,
        ).length,
        totalEstimatedHours: Number(
          tasks.reduce((sum, t) => sum + (t.estimatedEffortHours ?? 0), 0).toFixed(1),
        ),
      },
      velocityTrend: Array.from(dayBuckets.values()),
      workloadByMember: workloadByMember.sort((a, b) => b.assignedCount - a.assignedCount),
      projectHealth,
      approvalsSummary: {
        total: approvals.length,
        pending: approvals.filter(
          (a) => a.status === ApprovalStatus.PENDING || a.status === ApprovalStatus.IN_REVIEW,
        ).length,
        approved: approvals.filter((a) => a.status === ApprovalStatus.APPROVED).length,
        rejected: approvals.filter((a) => a.status === ApprovalStatus.REJECTED).length,
        avgDecisionHours,
      },
    };
  }
}
