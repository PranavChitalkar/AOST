import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrganizationRole, Priority } from '@prisma/client';
import { AiPlannerService } from '../modules/ai/ai-planner.service';

describe('AiPlannerService', () => {
  const configService = {
    get: (key: string) => {
      if (key === 'ai.apiKey') return '';
      if (key === 'ai.baseUrl') return 'https://api.openai.com/v1';
      if (key === 'ai.model') return 'gpt-4o-mini';
      return '';
    },
  } as unknown as ConfigService;

  const mockActivity = { record: jest.fn().mockResolvedValue({}) };
  const mockProjects = { ensureProjectAccess: jest.fn().mockResolvedValue({}) };

  it('reports unconfigured AI provider clearly without faking responses', async () => {
    const planner = new AiPlannerService(
      configService,
      {} as any,
      mockProjects as any,
      mockActivity as any,
    );

    const status = planner.getProviderStatus();
    expect(status.configured).toBe(false);

    await expect(
      planner.generatePlan({ description: 'Build an e-commerce platform with payments' }),
    ).rejects.toThrow('AI provider is not configured');
  });

  it('validates AI plan schema with Zod and rejects circular dependencies', () => {
    const planner = new AiPlannerService(
      configService,
      {} as any,
      mockProjects as any,
      mockActivity as any,
    );

    const validPlan = planner.validateAndSanitizePlan({
      projectTitle: 'E-Commerce MVP',
      summary: 'Storefront and checkout platform.',
      requirements: ['Authentication', 'Catalog', 'Checkout'],
      milestones: [{ title: 'M1', description: 'Core setup', dueDayOffset: 7 }],
      tasks: [
        {
          tempId: 'T1',
          title: 'Setup Auth',
          description: 'JWT auth',
          milestoneTitle: 'M1',
          priority: Priority.HIGH,
          estimatedHours: 8,
          startDayOffset: 0,
          dueDayOffset: 3,
          subtasks: [{ title: 'Login API', estimatedHours: 3 }],
          dependsOnTempIds: [],
        },
        {
          tempId: 'T2',
          title: 'Product Catalog',
          description: 'CRUD',
          milestoneTitle: 'M1',
          priority: Priority.MEDIUM,
          estimatedHours: 10,
          startDayOffset: 3,
          dueDayOffset: 7,
          subtasks: [],
          dependsOnTempIds: ['T1'],
        },
      ],
    });

    expect(validPlan.tasks).toHaveLength(2);

    expect(() =>
      planner.validateAndSanitizePlan({
        projectTitle: 'Cyclic Plan',
        summary: 'Should fail',
        requirements: ['Req'],
        milestones: [{ title: 'M1', description: 'M1', dueDayOffset: 5 }],
        tasks: [
          {
            tempId: 'T1',
            title: 'Task 1',
            description: 'D1',
            priority: Priority.HIGH,
            estimatedHours: 4,
            startDayOffset: 0,
            dueDayOffset: 2,
            subtasks: [],
            dependsOnTempIds: ['T2'],
          },
          {
            tempId: 'T2',
            title: 'Task 2',
            description: 'D2',
            priority: Priority.HIGH,
            estimatedHours: 4,
            startDayOffset: 2,
            dueDayOffset: 4,
            subtasks: [],
            dependsOnTempIds: ['T1'],
          },
        ],
      }),
    ).toThrow(BadRequestException);
  });

  it('persists approved plan inside a database transaction', async () => {
    const txMock = {
      project: { create: jest.fn().mockResolvedValue({ id: 'proj-1', name: 'E-Commerce MVP' }) },
      task: {
        create: jest
          .fn()
          .mockResolvedValueOnce({ id: 'task-1' })
          .mockResolvedValueOnce({ id: 'sub-1' })
          .mockResolvedValueOnce({ id: 'task-2' }),
      },
      taskDependency: {
        create: jest.fn().mockResolvedValue({ id: 'dep-1' }),
      },
    };
    const mockPrisma = {
      $transaction: jest.fn().mockImplementation((cb) => cb(txMock)),
    };

    const planner = new AiPlannerService(
      configService,
      mockPrisma as any,
      mockProjects as any,
      mockActivity as any,
    );

    const res = await planner.approveAndPersistPlan('org-1', 'user-1', OrganizationRole.OWNER, {
      createNewProject: true,
      plan: {
        projectTitle: 'E-Commerce MVP',
        summary: 'Storefront and checkout platform.',
        requirements: ['Auth', 'Checkout'],
        milestones: [{ title: 'M1', description: 'Launch', dueDayOffset: 10 }],
        tasks: [
          {
            tempId: 'T1',
            title: 'Auth',
            description: 'Auth flow',
            priority: 'HIGH',
            estimatedHours: 6,
            startDayOffset: 0,
            dueDayOffset: 4,
            subtasks: [{ title: 'JWT service', estimatedHours: 2 }],
            dependsOnTempIds: [],
          },
          {
            tempId: 'T2',
            title: 'Checkout',
            description: 'Payments',
            priority: 'MEDIUM',
            estimatedHours: 8,
            startDayOffset: 4,
            dueDayOffset: 8,
            subtasks: [],
            dependsOnTempIds: ['T1'],
          },
        ],
      },
    });

    expect(res.createdTaskCount).toBe(2);
    expect(res.createdSubtaskCount).toBe(1);
    expect(res.createdDependencyCount).toBe(1);
    expect(txMock.taskDependency.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        predecessorId: 'task-1',
        successorId: 'task-2',
      }),
    });
  });
});
