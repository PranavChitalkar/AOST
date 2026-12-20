import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApprovalStatus,
  AuditSeverity,
  NotificationType,
  OrganizationRole,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateApprovalRequestDto, DecideApprovalStepDto } from './dto/approvals.dto';

const APPROVAL_INCLUDE = {
  requester: { select: { id: true, fullName: true, email: true, jobTitle: true } },
  project: { select: { id: true, name: true } },
  task: { select: { id: true, title: true, status: true } },
  steps: {
    include: {
      approver: { select: { id: true, fullName: true, email: true } },
    },
    orderBy: { stepOrder: 'asc' as const },
  },
};

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async list(
    orgId: string,
    query: { status?: ApprovalStatus; projectId?: string } = {},
  ) {
    return this.prisma.approvalRequest.findMany({
      where: {
        organizationId: orgId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.projectId ? { projectId: query.projectId } : {}),
      },
      include: APPROVAL_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(orgId: string, actorId: string, actorEmail: string, dto: CreateApprovalRequestDto) {
    const stepRoles =
      dto.stepRoles && dto.stepRoles.length > 0
        ? dto.stepRoles
        : [OrganizationRole.PROJECT_MANAGER, OrganizationRole.ADMIN];

    if (dto.projectId) {
      const project = await this.prisma.project.findFirst({
        where: { id: dto.projectId, organizationId: orgId },
      });
      if (!project) {
        throw new BadRequestException('Project not found in organization');
      }
    }

    if (dto.taskId) {
      const task = await this.prisma.task.findFirst({
        where: { id: dto.taskId, organizationId: orgId },
      });
      if (!task) {
        throw new BadRequestException('Task not found in organization');
      }
    }

    const request = await this.prisma.approvalRequest.create({
      data: {
        organizationId: orgId,
        projectId: dto.projectId ?? null,
        taskId: dto.taskId ?? null,
        requesterId: actorId,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        entityType: dto.entityType,
        entityId: dto.entityId,
        status: ApprovalStatus.PENDING,
        currentStep: 1,
        totalSteps: stepRoles.length,
        payload: (dto.payload as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        steps: {
          create: stepRoles.map((role, index) => ({
            stepOrder: index + 1,
            requiredRole: role,
            status: ApprovalStatus.PENDING,
          })),
        },
      },
      include: APPROVAL_INCLUDE,
    });

    // Notify eligible step-1 approvers in the organization
    const step1Approvers = await this.prisma.organizationMember.findMany({
      where: {
        organizationId: orgId,
        role: { in: [stepRoles[0], OrganizationRole.OWNER] },
        userId: { not: actorId },
      },
      select: { userId: true },
    });

    await Promise.all(
      step1Approvers.map((m) =>
        this.notificationsService.create({
          organizationId: orgId,
          projectId: dto.projectId ?? null,
          userId: m.userId,
          type: NotificationType.TASK_UPDATED,
          title: 'Approval requested',
          message: `"${request.title}" is awaiting step 1 (${stepRoles[0]}) approval.`,
          entityType: 'APPROVAL',
          entityId: request.id,
        }),
      ),
    );

    await Promise.all([
      this.activityService.record({
        organizationId: orgId,
        projectId: dto.projectId ?? null,
        taskId: dto.taskId ?? null,
        actorId,
        action: 'APPROVAL_REQUESTED',
        entityType: 'APPROVAL',
        entityId: request.id,
        summary: `Submitted "${request.title}" for ${stepRoles.length}-step approval`,
      }),
      this.auditService.record({
        organizationId: orgId,
        actorId,
        actorEmail,
        action: 'APPROVAL_REQUEST_CREATED',
        resourceType: 'APPROVAL_REQUEST',
        resourceId: request.id,
        severity: AuditSeverity.INFO,
        afterState: {
          title: request.title,
          entityType: request.entityType,
          stepRoles,
        },
      }),
    ]);

    return request;
  }

  async decide(
    orgId: string,
    requestId: string,
    actorId: string,
    actorEmail: string,
    orgRole: OrganizationRole,
    dto: DecideApprovalStepDto,
  ) {
    const existing = await this.prisma.approvalRequest.findFirst({
      where: { id: requestId, organizationId: orgId },
      include: APPROVAL_INCLUDE,
    });
    if (!existing) {
      throw new NotFoundException('Approval request not found');
    }

    if (
      existing.status === ApprovalStatus.APPROVED ||
      existing.status === ApprovalStatus.REJECTED
    ) {
      throw new BadRequestException(`Approval request is already ${existing.status}`);
    }

    const activeStep = existing.steps.find((s) => s.stepOrder === existing.currentStep);
    if (!activeStep) {
      throw new BadRequestException('Active approval step not found');
    }

    const isAuthorized =
      orgRole === OrganizationRole.OWNER ||
      orgRole === activeStep.requiredRole ||
      (activeStep.requiredRole === OrganizationRole.PROJECT_MANAGER &&
        orgRole === OrganizationRole.ADMIN);

    if (!isAuthorized) {
      throw new ForbiddenException(
        `Step ${activeStep.stepOrder} requires ${activeStep.requiredRole} or OWNER role`,
      );
    }

    const now = new Date();
    let nextRequestStatus: ApprovalStatus = existing.status;
    let nextStepNumber = existing.currentStep;
    let decidedAt: Date | null = null;

    if (dto.decision === ApprovalStatus.APPROVED) {
      if (existing.currentStep >= existing.totalSteps) {
        nextRequestStatus = ApprovalStatus.APPROVED;
        decidedAt = now;
      } else {
        nextRequestStatus = ApprovalStatus.IN_REVIEW;
        nextStepNumber = existing.currentStep + 1;
      }
    } else {
      nextRequestStatus = dto.decision;
      decidedAt = now;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.approvalStep.update({
        where: { id: activeStep.id },
        data: {
          status: dto.decision,
          approverId: actorId,
          comment: dto.comment?.trim() || null,
          decidedAt: now,
        },
      });

      return tx.approvalRequest.update({
        where: { id: existing.id },
        data: {
          status: nextRequestStatus,
          currentStep: nextStepNumber,
          decidedAt,
        },
        include: APPROVAL_INCLUDE,
      });
    });

    if (existing.requesterId !== actorId) {
      await this.notificationsService.create({
        organizationId: orgId,
        projectId: existing.projectId,
        userId: existing.requesterId,
        type: NotificationType.TASK_UPDATED,
        title: `Approval ${dto.decision.toLowerCase().replace(/_/g, ' ')}`,
        message: `"${existing.title}" step ${activeStep.stepOrder} marked ${dto.decision}.`,
        entityType: 'APPROVAL',
        entityId: existing.id,
      });
    }

    await Promise.all([
      this.activityService.record({
        organizationId: orgId,
        projectId: existing.projectId,
        taskId: existing.taskId,
        actorId,
        action: `APPROVAL_${dto.decision}`,
        entityType: 'APPROVAL',
        entityId: existing.id,
        summary: `Marked step ${activeStep.stepOrder} of "${existing.title}" as ${dto.decision}`,
      }),
      this.auditService.record({
        organizationId: orgId,
        actorId,
        actorEmail,
        action: `APPROVAL_STEP_${dto.decision}`,
        resourceType: 'APPROVAL_REQUEST',
        resourceId: existing.id,
        severity:
          dto.decision === ApprovalStatus.REJECTED
            ? AuditSeverity.WARNING
            : AuditSeverity.INFO,
        beforeState: { status: existing.status, currentStep: existing.currentStep },
        afterState: { status: updated.status, currentStep: updated.currentStep, comment: dto.comment },
      }),
    ]);

    return updated;
  }
}
