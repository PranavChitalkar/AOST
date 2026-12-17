import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { ChatOpenAI } from '@langchain/openai';
import { AiProjectPlan } from '@ai-os/shared-types';
import { aiProjectPlanSchema } from '@ai-os/validation';
import { OrganizationRole, Priority, ProjectStatus, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { ProjectsService } from '../projects/projects.service';
import { ApprovePlanDto, GeneratePlanDto } from './dto/ai.dto';

const PlannerState = Annotation.Root({
  description: Annotation<string>(),
  projectName: Annotation<string | undefined>(),
  requirementsText: Annotation<string>(),
  rawPlanJson: Annotation<string>(),
  validatedPlan: Annotation<AiProjectPlan | null>(),
});

@Injectable()
export class AiPlannerService {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
    private readonly activityService: ActivityService,
  ) {}

  getProviderStatus() {
    const apiKey = this.configService.get<string>('ai.apiKey')?.trim() ?? '';
    const baseUrl = this.configService.get<string>('ai.baseUrl') ?? 'https://api.openai.com/v1';
    const model = this.configService.get<string>('ai.model') ?? 'gpt-4o-mini';

    return {
      configured: apiKey.length > 0,
      baseUrl,
      model,
      message:
        apiKey.length > 0
          ? `Connected to OpenAI-compatible provider (${model}).`
          : 'AI provider is not configured. Set OPENAI_API_KEY in .env to enable LLM project planning and open-ended assistant synthesis. Deterministic project queries remain active.',
    };
  }

  private createChatModel(): ChatOpenAI {
    const apiKey = this.configService.get<string>('ai.apiKey')?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'AI provider is not configured. Please set OPENAI_API_KEY in the backend environment to generate AI project plans.',
      );
    }

    return new ChatOpenAI({
      apiKey,
      model: this.configService.get<string>('ai.model') ?? 'gpt-4o-mini',
      temperature: 0.2,
      configuration: {
        baseURL: this.configService.get<string>('ai.baseUrl') ?? 'https://api.openai.com/v1',
      },
    });
  }

  validateAndSanitizePlan(raw: unknown): AiProjectPlan {
    const parsed = aiProjectPlanSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Generated AI project plan failed Zod schema validation',
        issues: parsed.error.issues,
      });
    }

    const plan = parsed.data;
    const validIds = new Set(plan.tasks.map((t) => t.tempId));

    // Filter invalid tempIds and self-dependencies, then detect cycles
    const sanitizedTasks = plan.tasks.map((t) => ({
      ...t,
      dependsOnTempIds: t.dependsOnTempIds.filter((dep) => dep !== t.tempId && validIds.has(dep)),
    }));

    const visited = new Map<string, 'visiting' | 'visited'>();
    const taskMap = new Map(sanitizedTasks.map((t) => [t.tempId, t]));

    const hasCycle = (id: string): boolean => {
      const state = visited.get(id);
      if (state === 'visiting') return true;
      if (state === 'visited') return false;
      visited.set(id, 'visiting');
      const task = taskMap.get(id);
      for (const predId of task?.dependsOnTempIds ?? []) {
        if (hasCycle(predId)) return true;
      }
      visited.set(id, 'visited');
      return false;
    };

    for (const task of sanitizedTasks) {
      if (hasCycle(task.tempId)) {
        throw new BadRequestException('Project plan contains circular task dependencies');
      }
    }

    return {
      ...plan,
      tasks: sanitizedTasks,
    } as AiProjectPlan;
  }

  private extractJson(text: string): unknown {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : text.trim();
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1) {
      throw new BadRequestException('LLM response did not contain valid JSON');
    }
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }

  async generatePlan(dto: GeneratePlanDto): Promise<AiProjectPlan> {
    const llm = this.createChatModel();

    const graph = new StateGraph(PlannerState)
      .addNode('analyzeRequirements', async (state) => {
        const res = await llm.invoke([
          {
            role: 'system',
            content:
              'You are a senior technical project architect. Extract concrete functional and non-functional requirements from the project description as a concise bulleted list.',
          },
          {
            role: 'user',
            content: `Project Name: ${state.projectName ?? 'Infer a concise name'}\nDescription:\n${state.description}`,
          },
        ]);
        const content = typeof res.content === 'string' ? res.content : JSON.stringify(res.content);
        return { requirementsText: content };
      })
      .addNode('generateStructuredPlan', async (state) => {
        const prompt = `Return ONLY valid JSON matching this exact structure (no markdown commentary outside JSON):
{
  "projectTitle": "string",
  "summary": "string",
  "requirements": ["string"],
  "milestones": [
    { "title": "string", "description": "string", "dueDayOffset": 7 }
  ],
  "tasks": [
    {
      "tempId": "T1",
      "title": "string",
      "description": "string",
      "milestoneTitle": "must match one of milestones[].title",
      "priority": "LOW | MEDIUM | HIGH | URGENT",
      "estimatedHours": 8,
      "startDayOffset": 0,
      "dueDayOffset": 5,
      "subtasks": [
        { "title": "string", "description": "string", "estimatedHours": 2 }
      ],
      "dependsOnTempIds": []
    }
  ]
}

Rules:
- Generate 3-5 realistic milestones and 6-12 actionable tasks with 1-3 subtasks each.
- Use sequential tempId values like T1, T2, T3...
- Ensure dependsOnTempIds references only earlier tempIds so the dependency graph is strictly acyclic.
- Project Name hint: ${state.projectName ?? 'N/A'}
- Description: ${state.description}
- Extracted Requirements:\n${state.requirementsText}`;

        const res = await llm.invoke([
          {
            role: 'system',
            content: 'You output strict JSON project plans for an enterprise project management platform.',
          },
          { role: 'user', content: prompt },
        ]);

        const content = typeof res.content === 'string' ? res.content : JSON.stringify(res.content);
        return { rawPlanJson: content };
      })
      .addNode('validatePlan', async (state) => {
        const parsedJson = this.extractJson(state.rawPlanJson);
        const validated = this.validateAndSanitizePlan(parsedJson);
        return { validatedPlan: validated };
      })
      .addEdge(START, 'analyzeRequirements')
      .addEdge('analyzeRequirements', 'generateStructuredPlan')
      .addEdge('generateStructuredPlan', 'validatePlan')
      .addEdge('validatePlan', END)
      .compile();

    const finalState = await graph.invoke({
      description: dto.description,
      projectName: dto.projectName,
      requirementsText: '',
      rawPlanJson: '',
      validatedPlan: null,
    });

    if (!finalState.validatedPlan) {
      throw new BadRequestException('Failed to produce a validated project plan');
    }

    return finalState.validatedPlan;
  }

  async approveAndPersistPlan(
    orgId: string,
    actorId: string,
    orgRole: OrganizationRole,
    dto: ApprovePlanDto,
  ) {
    const plan = this.validateAndSanitizePlan(dto.plan);
    const baseDate = dto.startDate ? new Date(dto.startDate) : new Date();
    const addDays = (days: number) => new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);

    const targetProjectId = dto.projectId;
    if (targetProjectId && dto.createNewProject === false) {
      await this.projectsService.ensureProjectAccess(orgId, targetProjectId, actorId, orgRole);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      let project;
      if (targetProjectId && dto.createNewProject === false) {
        project = await tx.project.findFirstOrThrow({
          where: { id: targetProjectId, organizationId: orgId },
        });
      } else {
        const maxDueOffset = Math.max(
          7,
          ...plan.tasks.map((t) => t.dueDayOffset),
          ...plan.milestones.map((m) => m.dueDayOffset),
        );
        project = await tx.project.create({
          data: {
            organizationId: orgId,
            ownerId: actorId,
            name: plan.projectTitle,
            description: plan.summary,
            status: ProjectStatus.PLANNED,
            priority: Priority.MEDIUM,
            startDate: baseDate,
            dueDate: addDays(maxDueOffset),
            members: {
              create: [{ userId: actorId, role: 'LEAD' }],
            },
          },
        });
      }

      const tempIdToTaskId = new Map<string, string>();
      let createdTaskCount = 0;
      let createdSubtaskCount = 0;

      for (let i = 0; i < plan.tasks.length; i++) {
        const draft = plan.tasks[i];
        const createdTask = await tx.task.create({
          data: {
            organizationId: orgId,
            projectId: project.id,
            createdById: actorId,
            title: draft.title,
            description: draft.description || null,
            milestoneTitle: draft.milestoneTitle || null,
            priority: draft.priority as Priority,
            status: TaskStatus.TODO,
            startDate: addDays(draft.startDayOffset),
            dueDate: addDays(Math.max(draft.startDayOffset, draft.dueDayOffset)),
            estimatedEffortHours: draft.estimatedHours,
            position: i + 1,
          },
        });
        tempIdToTaskId.set(draft.tempId, createdTask.id);
        createdTaskCount++;

        for (let s = 0; s < draft.subtasks.length; s++) {
          const sub = draft.subtasks[s];
          await tx.task.create({
            data: {
              organizationId: orgId,
              projectId: project.id,
              parentTaskId: createdTask.id,
              createdById: actorId,
              title: sub.title,
              description: sub.description || null,
              milestoneTitle: draft.milestoneTitle || null,
              priority: draft.priority as Priority,
              status: TaskStatus.TODO,
              estimatedEffortHours: sub.estimatedHours,
              position: s + 1,
            },
          });
          createdSubtaskCount++;
        }
      }

      let createdDependencyCount = 0;
      for (const draft of plan.tasks) {
        const successorId = tempIdToTaskId.get(draft.tempId);
        if (!successorId) continue;

        for (const predTempId of draft.dependsOnTempIds) {
          const predecessorId = tempIdToTaskId.get(predTempId);
          if (!predecessorId || predecessorId === successorId) continue;

          await tx.taskDependency.create({
            data: {
              organizationId: orgId,
              projectId: project.id,
              predecessorId,
              successorId,
            },
          });
          createdDependencyCount++;
        }
      }

      return {
        project,
        createdTaskCount,
        createdSubtaskCount,
        createdDependencyCount,
      };
    });

    await this.activityService.record({
      organizationId: orgId,
      projectId: result.project.id,
      actorId,
      action: 'AI_PLAN_APPROVED',
      entityType: 'PROJECT',
      entityId: result.project.id,
      summary: `Approved AI project plan creating ${result.createdTaskCount} tasks, ${result.createdSubtaskCount} subtasks, and ${result.createdDependencyCount} dependencies`,
    });

    return result;
  }
}
