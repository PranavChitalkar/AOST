import { BadRequestException } from '@nestjs/common';
import { OrganizationRole, TaskStatus } from '@prisma/client';
import { DependenciesService } from '../modules/dependencies/dependencies.service';
import { ProjectsService } from '../modules/projects/projects.service';
import { TasksService } from '../modules/tasks/tasks.service';

describe('Projects, Tasks, Dependencies & Notifications', () => {
  const mockActivity = { record: jest.fn().mockResolvedValue({}) };
  const mockNotifications = { create: jest.fn().mockResolvedValue({}) };
  const mockGateway = { emitToProject: jest.fn(), emitToUser: jest.fn() };

  beforeEach(() => jest.clearAllMocks());

  it('creates and lists projects scoped strictly to organizationId', async () => {
    const mockPrisma = {
      organizationMember: {
        findMany: jest.fn().mockResolvedValue([{ userId: 'u1' }]),
      },
      project: {
        create: jest.fn().mockResolvedValue({
          id: 'p1',
          organizationId: 'org1',
          name: 'Portal v2',
          ownerId: 'u1',
          owner: { id: 'u1', fullName: 'Owner' },
          members: [],
        }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      $transaction: jest.fn().mockImplementation((ops) => Promise.all(ops)),
    };

    const projectsService = new ProjectsService(mockPrisma as any, mockActivity as any);
    const created = await projectsService.create('org1', 'u1', { name: 'Portal v2' });
    expect(created.organizationId).toBe('org1');
    expect(mockActivity.record).toHaveBeenCalled();

    await projectsService.list('org1', 'u1', OrganizationRole.OWNER, { page: 1, pageSize: 20 });
    expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: 'org1' }),
      }),
    );
  });

  it('creates task, rejects cross-org assignee, and sends notification on valid assignment', async () => {
    const mockProjectsService = {
      ensureProjectAccess: jest.fn().mockResolvedValue({ id: 'p1', organizationId: 'org1' }),
    };

    const mockPrisma = {
      organizationMember: {
        findUnique: jest.fn(),
      },
      projectMember: {
        upsert: jest.fn().mockResolvedValue({}),
      },
      task: {
        aggregate: jest.fn().mockResolvedValue({ _max: { position: 0 } }),
        create: jest.fn().mockResolvedValue({
          id: 't1',
          title: 'Build API',
          organizationId: 'org1',
          projectId: 'p1',
          assigneeId: 'u2',
          status: TaskStatus.TODO,
        }),
      },
    };

    const tasksService = new TasksService(
      mockPrisma as any,
      mockProjectsService as any,
      mockActivity as any,
      mockNotifications as any,
      mockGateway as any,
    );

    // Cross-org user rejected
    mockPrisma.organizationMember.findUnique.mockResolvedValueOnce(null);
    await expect(
      tasksService.create('org1', 'p1', 'u1', OrganizationRole.OWNER, {
        title: 'Build API',
        assigneeId: 'outsider-user',
      }),
    ).rejects.toThrow(BadRequestException);

    // Valid org member assigned -> creates task & notification
    mockPrisma.organizationMember.findUnique.mockResolvedValueOnce({ userId: 'u2' });
    const task = await tasksService.create('org1', 'p1', 'u1', OrganizationRole.OWNER, {
      title: 'Build API',
      assigneeId: 'u2',
    });

    expect(task.id).toBe('t1');
    expect(mockNotifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u2',
        type: 'TASK_ASSIGNED',
        entityId: 't1',
      }),
    );
    expect(mockGateway.emitToProject).toHaveBeenCalledWith('p1', 'task:created', task);
  });

  it('prevents circular dependencies and computes deterministic downstream impact', async () => {
    const mockProjectsService = {
      ensureProjectAccess: jest.fn().mockResolvedValue({ id: 'p1', organizationId: 'org1' }),
    };
    const mockPrisma = {
      task: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            { id: 'A', title: 'Task A' },
            { id: 'C', title: 'Task C' },
          ])
          .mockResolvedValueOnce([
            { id: 'A', title: 'Task A', status: TaskStatus.IN_PROGRESS, priority: 'HIGH', dueDate: null, assignee: null },
            { id: 'B', title: 'Task B', status: TaskStatus.TODO, priority: 'MEDIUM', dueDate: null, assignee: null },
            { id: 'C', title: 'Task C', status: TaskStatus.TODO, priority: 'LOW', dueDate: null, assignee: null },
          ]),
      },
      taskDependency: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([
          { predecessorId: 'A', successorId: 'B' },
          { predecessorId: 'B', successorId: 'C' },
        ]),
        create: jest.fn(),
      },
    };

    const depService = new DependenciesService(
      mockPrisma as any,
      mockProjectsService as any,
      mockActivity as any,
      mockGateway as any,
    );

    // Attempt C -> A creates cycle A -> B -> C -> A
    await expect(
      depService.create('org1', 'p1', 'u1', OrganizationRole.OWNER, {
        predecessorId: 'C',
        successorId: 'A',
      }),
    ).rejects.toThrow('circular dependency');

    // Downstream impact from A must include B (depth 1) and C (depth 2)
    const impact = await depService.getDownstreamImpact('org1', 'p1', 'A', 'u1', OrganizationRole.OWNER);
    expect(impact.affectedCount).toBe(2);
    expect(impact.affectedTasks.map((t) => `${t.id}:${t.depth}`)).toEqual(['B:1', 'C:2']);
  });
});
