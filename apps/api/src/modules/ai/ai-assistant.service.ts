import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import { OrganizationRole, TaskStatus } from '@prisma/client';
import { AiToolsService } from './ai-tools.service';
import { AssistantChatDto } from './dto/ai.dto';

export interface AssistantResponse {
  answer: string;
  mode: 'deterministic' | 'llm';
  projectId: string;
  stats: {
    totalTasks: number;
    completedTasks: number;
    pendingTasks: number;
    blockedTasks: number;
    overdueTasks: number;
    completionPercentage: number;
  };
  referencedTasks?: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    dueDate: Date | null;
    assigneeName: string | null;
  }>;
}

@Injectable()
export class AiAssistantService {
  constructor(
    private readonly configService: ConfigService,
    private readonly aiTools: AiToolsService,
  ) {}

  async ask(
    orgId: string,
    userId: string,
    orgRole: OrganizationRole,
    dto: AssistantChatDto,
  ): Promise<AssistantResponse> {
    const snapshot = await this.aiTools.getAuthorizedProjectSnapshot(
      orgId,
      dto.projectId,
      userId,
      orgRole,
    );

    const q = dto.question.toLowerCase().trim();

    // 1. Deterministic query: completion percentage / progress
    if (
      q.includes('completion') ||
      q.includes('percentage') ||
      q.includes('progress')
    ) {
      return {
        answer: `**${snapshot.project.name}** is **${snapshot.stats.completionPercentage}% complete** (${snapshot.stats.completedTasks} of ${snapshot.stats.totalTasks} tasks completed, ${snapshot.stats.pendingTasks} pending, ${snapshot.stats.blockedTasks} blocked, and ${snapshot.stats.overdueTasks} overdue).`,
        mode: 'deterministic',
        projectId: snapshot.project.id,
        stats: snapshot.stats,
      };
    }

    // 2. Deterministic query: overdue tasks
    if (q.includes('overdue') || q.includes('late') || q.includes('missed deadline')) {
      const list = snapshot.overdueTasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        assigneeName: t.assignee?.fullName ?? null,
      }));

      const answer =
        list.length === 0
          ? `There are currently **0 overdue tasks** in **${snapshot.project.name}**.`
          : `There ${list.length === 1 ? 'is' : 'are'} **${list.length} overdue task${list.length === 1 ? '' : 's'}** in **${snapshot.project.name}**:\n` +
            list
              .map(
                (t) =>
                  `- **${t.title}** (${t.priority}, due ${t.dueDate ? t.dueDate.toISOString().slice(0, 10) : 'N/A'}, assignee: ${t.assigneeName ?? 'Unassigned'})`,
              )
              .join('\n');

      return {
        answer,
        mode: 'deterministic',
        projectId: snapshot.project.id,
        stats: snapshot.stats,
        referencedTasks: list,
      };
    }

    // 3. Deterministic query: blocked tasks
    if (q.includes('blocked') || q.includes('blocker') || q.includes('stuck')) {
      const completedSet = new Set(
        snapshot.tasks.filter((t) => t.status === TaskStatus.COMPLETED).map((t) => t.id),
      );
      const blockedByDepIds = new Set(
        snapshot.dependencies
          .filter((d) => !completedSet.has(d.predecessorId))
          .map((d) => d.successorId),
      );

      const blockedList = snapshot.tasks
        .filter(
          (t) =>
            t.status === TaskStatus.BLOCKED ||
            (t.status !== TaskStatus.COMPLETED && blockedByDepIds.has(t.id)),
        )
        .map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          dueDate: t.dueDate,
          assigneeName: t.assignee?.fullName ?? null,
        }));

      const answer =
        blockedList.length === 0
          ? `No tasks are currently blocked in **${snapshot.project.name}**.`
          : `Found **${blockedList.length} blocked task${blockedList.length === 1 ? '' : 's'}** (marked Blocked or waiting on incomplete predecessors):\n` +
            blockedList
              .map(
                (t) =>
                  `- **${t.title}** (${t.status}, assignee: ${t.assigneeName ?? 'Unassigned'})`,
              )
              .join('\n');

      return {
        answer,
        mode: 'deterministic',
        projectId: snapshot.project.id,
        stats: snapshot.stats,
        referencedTasks: blockedList,
      };
    }

    // 4. Deterministic query: tasks assigned to a specific member
    const matchedMember = snapshot.project.members.find((m) => {
      const firstName = m.fullName.split(' ')[0].toLowerCase();
      return (
        q.includes(m.fullName.toLowerCase()) ||
        q.includes(m.email.toLowerCase()) ||
        (firstName.length > 2 && q.includes(firstName) && (q.includes('assign') || q.includes('task') || q.includes('working')))
      );
    });
    if (matchedMember && (q.includes('assign') || q.includes('task') || q.includes('who') || q.includes('work'))) {
      const memberTasks = snapshot.tasks
        .filter((t) => t.assigneeId === matchedMember.id)
        .map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          dueDate: t.dueDate,
          assigneeName: matchedMember.fullName,
        }));

      const answer =
        memberTasks.length === 0
          ? `**${matchedMember.fullName}** currently has no assigned tasks in **${snapshot.project.name}**.`
          : `**${matchedMember.fullName}** has **${memberTasks.length} assigned task${memberTasks.length === 1 ? '' : 's'}**:\n` +
            memberTasks
              .map((t) => `- **${t.title}** — ${t.status} (${t.priority})`)
              .join('\n');

      return {
        answer,
        mode: 'deterministic',
        projectId: snapshot.project.id,
        stats: snapshot.stats,
        referencedTasks: memberTasks,
      };
    }

    // 5. Deterministic summary if asked to summarize and no LLM key is configured (or as clean summary)
    const apiKey = this.configService.get<string>('ai.apiKey')?.trim() ?? '';
    if (!apiKey) {
      if (q.includes('summary') || q.includes('summarize') || q.includes('overview') || q.includes('focus')) {
        const focusTasks = snapshot.tasks
          .filter((t) => t.status !== TaskStatus.COMPLETED)
          .slice(0, 5)
          .map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            dueDate: t.dueDate,
            assigneeName: t.assignee?.fullName ?? null,
          }));

        return {
          answer:
            `### Project Summary: ${snapshot.project.name}\n` +
            `- **Status:** ${snapshot.project.status} | **Priority:** ${snapshot.project.priority}\n` +
            `- **Completion:** ${snapshot.stats.completionPercentage}% (${snapshot.stats.completedTasks}/${snapshot.stats.totalTasks} tasks)\n` +
            `- **Pending:** ${snapshot.stats.pendingTasks} | **Blocked:** ${snapshot.stats.blockedTasks} | **Overdue:** ${snapshot.stats.overdueTasks}\n\n` +
            (focusTasks.length > 0
              ? `**Top Open Tasks:**\n` +
                focusTasks
                  .map((t) => `- **${t.title}** (${t.status}, ${t.priority}, assignee: ${t.assigneeName ?? 'Unassigned'})`)
                  .join('\n')
              : 'All tasks are completed!'),
          mode: 'deterministic',
          projectId: snapshot.project.id,
          stats: snapshot.stats,
          referencedTasks: focusTasks,
        };
      }

      throw new ServiceUnavailableException(
        'AI provider is not configured for open-ended reasoning. Set OPENAI_API_KEY in .env, or ask deterministic questions like completion percentage, overdue tasks, blocked tasks, project summary, or tasks assigned to a member.',
      );
    }

    // 6. LLM-powered synthesis strictly grounded in real DB snapshot
    const llm = new ChatOpenAI({
      apiKey,
      model: this.configService.get<string>('ai.model') ?? 'gpt-4o-mini',
      temperature: 0.1,
      configuration: {
        baseURL: this.configService.get<string>('ai.baseUrl') ?? 'https://api.openai.com/v1',
      },
    });

    const contextPayload = {
      project: snapshot.project,
      stats: snapshot.stats,
      tasks: snapshot.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        milestoneTitle: t.milestoneTitle,
        assignee: t.assignee?.fullName ?? 'Unassigned',
      })),
      dependencies: snapshot.dependencies,
    };

    const response = await llm.invoke([
      {
        role: 'system',
        content:
          'You are the AI Project Assistant for an enterprise project management platform. Answer ONLY using the provided JSON project data. Never invent tasks, dates, assignees, or statistics. Be concise and actionable.',
      },
      {
        role: 'user',
        content: `Authorized Project Data:\n${JSON.stringify(contextPayload, null, 2)}\n\nQuestion: ${dto.question}`,
      },
    ]);

    const answer =
      typeof response.content === 'string' ? response.content : JSON.stringify(response.content);

    return {
      answer,
      mode: 'llm',
      projectId: snapshot.project.id,
      stats: snapshot.stats,
    };
  }
}
