import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationRole, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { EventsGateway } from '../../gateways/events.gateway';
import { ActivityService } from '../activity/activity.service';
import { ProjectsService } from '../projects/projects.service';
import { CreateDependencyDto } from './dto/dependency.dto';

@Injectable()
export class DependenciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
    private readonly activityService: ActivityService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  /**
   * Deterministic cycle check: returns true if `targetId` is reachable from `startId`
   * following directed edges (predecessor -> successor).
   */
  hasPath(edges: Array<{ predecessorId: string; successorId: string }>, startId: string, targetId: string): boolean {
    if (startId === targetId) return true;
    const adjacency = new Map<string, string[]>();
    for (const edge of edges) {
      if (!adjacency.has(edge.predecessorId)) {
        adjacency.set(edge.predecessorId, []);
      }
      adjacency.get(edge.predecessorId)!.push(edge.successorId);
    }

    const visited = new Set<string>();
    const queue: string[] = [startId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === targetId) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      for (const next of adjacency.get(current) ?? []) {
        if (!visited.has(next)) {
          queue.push(next);
        }
      }
    }
    return false;
  }

  /**
   * Deterministic downstream impact calculation: finds all tasks transitively
   * dependent on `rootTaskId` (e.g. A -> B -> C returns B at depth 1, C at depth 2).
   */
  computeDownstreamImpact(
    tasks: Array<{
      id: string;
      title: string;
      status: TaskStatus;
      priority: string;
      dueDate: Date | null;
      assignee: { id: string; fullName: string } | null;
    }>,
    edges: Array<{ predecessorId: string; successorId: string }>,
    rootTaskId: string,
  ) {
    const taskMap = new Map(tasks.map((t) => [t.id, t]));
    const adjacency = new Map<string, string[]>();
    for (const edge of edges) {
      if (!adjacency.has(edge.predecessorId)) {
        adjacency.set(edge.predecessorId, []);
      }
      adjacency.get(edge.predecessorId)!.push(edge.successorId);
    }

    const visited = new Set<string>([rootTaskId]);
    const queue: Array<{ id: string; depth: number }> = [{ id: rootTaskId, depth: 0 }];
    const affected: Array<{
      id: string;
      title: string;
      status: TaskStatus;
      priority: string;
      dueDate: Date | null;
      assignee: { id: string; fullName: string } | null;
      depth: number;
    }> = [];

    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;
      for (const nextId of adjacency.get(id) ?? []) {
        if (!visited.has(nextId)) {
          visited.add(nextId);
          const task = taskMap.get(nextId);
          if (task) {
            affected.push({ ...task, depth: depth + 1 });
          }
          queue.push({ id: nextId, depth: depth + 1 });
        }
      }
    }

    return {
      sourceTaskId: rootTaskId,
      affectedCount: affected.length,
      affectedTasks: affected,
    };
  }

  async create(
    orgId: string,
    projectId: string,
    actorId: string,
    orgRole: OrganizationRole,
    dto: CreateDependencyDto,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    if (dto.predecessorId === dto.successorId) {
      throw new BadRequestException('A task cannot depend on itself');
    }

    const tasks = await this.prisma.task.findMany({
      where: {
        organizationId: orgId,
        projectId,
        id: { in: [dto.predecessorId, dto.successorId] },
      },
      select: { id: true, title: true },
    });

    if (tasks.length !== 2) {
      throw new BadRequestException('Both predecessor and successor tasks must belong to this project');
    }

    const existing = await this.prisma.taskDependency.findUnique({
      where: {
        predecessorId_successorId: {
          predecessorId: dto.predecessorId,
          successorId: dto.successorId,
        },
      },
    });
    if (existing) {
      throw new ConflictException('This dependency already exists');
    }

    const allEdges = await this.prisma.taskDependency.findMany({
      where: { organizationId: orgId, projectId },
      select: { predecessorId: true, successorId: true },
    });

    // Adding predecessor -> successor creates a cycle iff successor can already reach predecessor
    if (this.hasPath(allEdges, dto.successorId, dto.predecessorId)) {
      throw new BadRequestException(
        'Cannot create dependency: this would introduce a circular dependency cycle',
      );
    }

    const dependency = await this.prisma.taskDependency.create({
      data: {
        organizationId: orgId,
        projectId,
        predecessorId: dto.predecessorId,
        successorId: dto.successorId,
      },
      include: {
        predecessor: { select: { id: true, title: true, status: true } },
        successor: { select: { id: true, title: true, status: true } },
      },
    });

    const predTitle = tasks.find((t) => t.id === dto.predecessorId)?.title ?? dto.predecessorId;
    const succTitle = tasks.find((t) => t.id === dto.successorId)?.title ?? dto.successorId;

    await this.activityService.record({
      organizationId: orgId,
      projectId,
      taskId: dto.successorId,
      actorId,
      action: 'DEPENDENCY_CREATED',
      entityType: 'TASK_DEPENDENCY',
      entityId: dependency.id,
      summary: `Linked dependency "${predTitle}" → "${succTitle}"`,
    });

    this.eventsGateway.emitToProject(projectId, 'dependency:updated', { projectId });
    return dependency;
  }

  async remove(
    orgId: string,
    projectId: string,
    dependencyId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const existing = await this.prisma.taskDependency.findFirst({
      where: { id: dependencyId, projectId, organizationId: orgId },
      include: {
        predecessor: { select: { title: true } },
        successor: { select: { title: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('Dependency not found in this project');
    }

    await this.prisma.taskDependency.delete({ where: { id: dependencyId } });

    await this.activityService.record({
      organizationId: orgId,
      projectId,
      actorId,
      action: 'DEPENDENCY_REMOVED',
      entityType: 'TASK_DEPENDENCY',
      entityId: dependencyId,
      summary: `Removed dependency "${existing.predecessor.title}" → "${existing.successor.title}"`,
    });

    this.eventsGateway.emitToProject(projectId, 'dependency:updated', { projectId });
    return { success: true };
  }

  async getProjectGraph(
    orgId: string,
    projectId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const [tasks, edges] = await Promise.all([
      this.prisma.task.findMany({
        where: { organizationId: orgId, projectId, parentTaskId: null },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          milestoneTitle: true,
          assignee: { select: { id: true, fullName: true } },
        },
        orderBy: { position: 'asc' },
      }),
      this.prisma.taskDependency.findMany({
        where: { organizationId: orgId, projectId },
        include: {
          predecessor: { select: { id: true, title: true, status: true } },
          successor: { select: { id: true, title: true, status: true } },
        },
      }),
    ]);

    const taskStatusMap = new Map(tasks.map((t) => [t.id, t.status]));

    const nodes = tasks.map((task) => {
      const incoming = edges.filter((e) => e.successorId === task.id);
      const outgoing = edges.filter((e) => e.predecessorId === task.id);
      const hasIncompletePredecessor = incoming.some(
        (e) => taskStatusMap.get(e.predecessorId) !== TaskStatus.COMPLETED,
      );
      const isBlocked = task.status === TaskStatus.BLOCKED || (task.status !== TaskStatus.COMPLETED && hasIncompletePredecessor);

      return {
        ...task,
        isBlocked,
        hasIncompletePredecessor,
        predecessorCount: incoming.length,
        successorCount: outgoing.length,
      };
    });

    return {
      nodes,
      edges,
      blockedTaskIds: nodes.filter((n) => n.isBlocked).map((n) => n.id),
    };
  }

  async getDownstreamImpact(
    orgId: string,
    projectId: string,
    taskId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const [tasks, edges] = await Promise.all([
      this.prisma.task.findMany({
        where: { organizationId: orgId, projectId, parentTaskId: null },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          assignee: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.taskDependency.findMany({
        where: { organizationId: orgId, projectId },
        select: { predecessorId: true, successorId: true },
      }),
    ]);

    if (!tasks.some((t) => t.id === taskId)) {
      throw new NotFoundException('Task not found in this project');
    }

    return this.computeDownstreamImpact(tasks, edges, taskId);
  }
}
