import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, OrganizationRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { EventsGateway } from '../../gateways/events.gateway';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectsService } from '../projects/projects.service';
import { CreateCommentDto } from './dto/comment.dto';

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
    private readonly activityService: ActivityService,
    private readonly notificationsService: NotificationsService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  async list(
    orgId: string,
    projectId: string,
    taskId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, projectId, organizationId: orgId },
      select: { id: true },
    });
    if (!task) {
      throw new NotFoundException('Task not found in this project');
    }

    return this.prisma.taskComment.findMany({
      where: { organizationId: orgId, projectId, taskId },
      include: {
        author: {
          select: { id: true, fullName: true, email: true, avatarUrl: true, jobTitle: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(
    orgId: string,
    projectId: string,
    taskId: string,
    actorId: string,
    orgRole: OrganizationRole,
    dto: CreateCommentDto,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, projectId, organizationId: orgId },
      select: { id: true, title: true, assigneeId: true, createdById: true },
    });
    if (!task) {
      throw new NotFoundException('Task not found in this project');
    }

    // Resolve mentions from explicit IDs and @Name / @email matches inside org
    const orgMembers = await this.prisma.organizationMember.findMany({
      where: { organizationId: orgId },
      include: { user: { select: { id: true, fullName: true, email: true } } },
    });

    const mentionedSet = new Set<string>();
    const validOrgUserIds = new Set(orgMembers.map((m) => m.userId));

    for (const id of dto.mentionedUserIds ?? []) {
      if (validOrgUserIds.has(id) && id !== actorId) {
        mentionedSet.add(id);
      }
    }

    const lowerContent = dto.content.toLowerCase();
    for (const m of orgMembers) {
      if (m.userId === actorId) continue;
      const fullNameMention = `@${m.user.fullName.toLowerCase()}`;
      const firstNameMention = `@${m.user.fullName.split(' ')[0].toLowerCase()}`;
      const emailMention = `@${m.user.email.toLowerCase()}`;
      if (
        lowerContent.includes(fullNameMention) ||
        lowerContent.includes(emailMention) ||
        (firstNameMention.length > 2 && lowerContent.includes(firstNameMention))
      ) {
        mentionedSet.add(m.userId);
      }
    }

    const mentionedIds = Array.from(mentionedSet);

    const comment = await this.prisma.taskComment.create({
      data: {
        organizationId: orgId,
        projectId,
        taskId,
        authorId: actorId,
        content: dto.content.trim(),
        mentionedIds,
      },
      include: {
        author: {
          select: { id: true, fullName: true, email: true, avatarUrl: true, jobTitle: true },
        },
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      projectId,
      taskId,
      actorId,
      action: 'COMMENT_ADDED',
      entityType: 'TASK',
      entityId: taskId,
      summary: `Commented on "${task.title}"`,
    });

    for (const mentionedUserId of mentionedIds) {
      await this.notificationsService.create({
        organizationId: orgId,
        projectId,
        userId: mentionedUserId,
        type: NotificationType.USER_MENTIONED,
        title: `${comment.author.fullName} mentioned you`,
        message: `You were mentioned in a comment on "${task.title}".`,
        entityType: 'TASK',
        entityId: taskId,
      });
    }

    if (
      task.assigneeId &&
      task.assigneeId !== actorId &&
      !mentionedSet.has(task.assigneeId)
    ) {
      await this.notificationsService.create({
        organizationId: orgId,
        projectId,
        userId: task.assigneeId,
        type: NotificationType.NEW_COMMENT,
        title: 'New comment on your task',
        message: `${comment.author.fullName} commented on "${task.title}".`,
        entityType: 'TASK',
        entityId: taskId,
      });
    }

    this.eventsGateway.emitToProject(projectId, 'comment:created', {
      taskId,
      projectId,
      comment,
    });

    return comment;
  }

  async remove(
    orgId: string,
    projectId: string,
    taskId: string,
    commentId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const comment = await this.prisma.taskComment.findFirst({
      where: { id: commentId, taskId, projectId, organizationId: orgId },
    });
    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    const canModerate =
      comment.authorId === actorId ||
      orgRole === OrganizationRole.OWNER ||
      orgRole === OrganizationRole.ADMIN;
    if (!canModerate) {
      throw new ForbiddenException('You can only delete your own comments');
    }

    await this.prisma.taskComment.delete({ where: { id: commentId } });
    return { success: true };
  }
}
