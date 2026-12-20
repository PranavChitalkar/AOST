import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuditSeverity, InvitationStatus, OrganizationRole } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { AuditService } from '../audit/audit.service';
import { EmailIntegrationService } from '../integrations/email-integration.service';
import { AddMemberDto, CreateInvitationDto, UpdateMemberRoleDto } from './dto/member.dto';

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
    private readonly emailService: EmailIntegrationService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  async listMembers(orgId: string) {
    const members = await this.prisma.organizationMember.findMany({
      where: { organizationId: orgId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            jobTitle: true,
            avatarUrl: true,
            lastLoginAt: true,
          },
        },
      },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    });

    return members.map((m) => ({
      id: m.id,
      userId: m.userId,
      organizationId: m.organizationId,
      role: m.role,
      joinedAt: m.joinedAt,
      user: m.user,
    }));
  }

  async addMember(orgId: string, actorId: string, dto: AddMemberDto) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, fullName: true, jobTitle: true, avatarUrl: true },
    });

    if (!user) {
      throw new NotFoundException(
        `No registered user found with email "${email}". Send an invitation instead.`,
      );
    }

    const existing = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: orgId, userId: user.id } },
    });
    if (existing) {
      throw new ConflictException('User is already a member of this organization');
    }

    const member = await this.prisma.organizationMember.create({
      data: {
        organizationId: orgId,
        userId: user.id,
        role: dto.role,
      },
      include: {
        user: {
          select: { id: true, email: true, fullName: true, jobTitle: true, avatarUrl: true },
        },
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      actorId,
      action: 'MEMBER_ADDED',
      entityType: 'MEMBER',
      entityId: member.id,
      summary: `Added ${user.fullName} (${dto.role}) to the organization`,
    });

    return member;
  }

  async updateRole(orgId: string, memberId: string, actorId: string, dto: UpdateMemberRoleDto) {
    const member = await this.prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId: orgId },
      include: { user: { select: { id: true, fullName: true } } },
    });

    if (!member) {
      throw new NotFoundException('Organization member not found');
    }

    if (member.role === OrganizationRole.OWNER && dto.role !== OrganizationRole.OWNER) {
      const ownerCount = await this.prisma.organizationMember.count({
        where: { organizationId: orgId, role: OrganizationRole.OWNER },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException('Organization must retain at least one Owner');
      }
    }

    const updated = await this.prisma.organizationMember.update({
      where: { id: memberId },
      data: { role: dto.role },
      include: {
        user: {
          select: { id: true, email: true, fullName: true, jobTitle: true, avatarUrl: true },
        },
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      actorId,
      action: 'MEMBER_ROLE_UPDATED',
      entityType: 'MEMBER',
      entityId: member.id,
      summary: `Updated ${member.user.fullName}'s role to ${dto.role}`,
    });

    await this.auditService?.record({
      organizationId: orgId,
      actorId,
      action: 'MEMBER_ROLE_UPDATED',
      resourceType: 'ORGANIZATION_MEMBER',
      resourceId: member.id,
      severity: AuditSeverity.WARNING,
      beforeState: { role: member.role },
      afterState: { role: dto.role },
    });

    return updated;
  }

  async removeMember(orgId: string, memberId: string, actorId: string) {
    const member = await this.prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId: orgId },
      include: { user: { select: { id: true, fullName: true } } },
    });

    if (!member) {
      throw new NotFoundException('Organization member not found');
    }

    if (member.role === OrganizationRole.OWNER) {
      const ownerCount = await this.prisma.organizationMember.count({
        where: { organizationId: orgId, role: OrganizationRole.OWNER },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException('Cannot remove the last Owner of the organization');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.projectMember.deleteMany({
        where: {
          userId: member.userId,
          project: { organizationId: orgId },
        },
      });
      await tx.organizationMember.delete({ where: { id: memberId } });
    });

    await this.activityService.record({
      organizationId: orgId,
      actorId,
      action: 'MEMBER_REMOVED',
      entityType: 'MEMBER',
      entityId: member.id,
      summary: `Removed ${member.user.fullName} from the organization`,
    });

    await this.auditService?.record({
      organizationId: orgId,
      actorId,
      action: 'MEMBER_REMOVED',
      resourceType: 'ORGANIZATION_MEMBER',
      resourceId: member.id,
      severity: AuditSeverity.CRITICAL,
      beforeState: { userId: member.userId, role: member.role },
    });

    return { success: true };
  }

  async createInvitation(orgId: string, actorId: string, dto: CreateInvitationDto) {
    const email = dto.email ? dto.email.toLowerCase().trim() : '*';
    const token = randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    if (email !== '*') {
      const existingUser = await this.prisma.user.findUnique({ where: { email } });
      if (existingUser) {
        const existingMember = await this.prisma.organizationMember.findUnique({
          where: { organizationId_userId: { organizationId: orgId, userId: existingUser.id } },
        });
        if (existingMember) {
          throw new ConflictException('User is already a member of this organization');
        }
      }
    }

    const invitation = await this.prisma.invitation.create({
      data: {
        organizationId: orgId,
        email,
        role: dto.role,
        token,
        status: InvitationStatus.PENDING,
        invitedById: actorId,
        expiresAt,
      },
      include: {
        invitedBy: { select: { id: true, fullName: true, email: true } },
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      actorId,
      action: 'INVITATION_CREATED',
      entityType: 'INVITATION',
      entityId: invitation.id,
      summary:
        email === '*'
          ? `Generated a ${dto.role} invitation link`
          : `Invited ${email} as ${dto.role}`,
    });

    let emailDispatch: { sent: boolean; reason?: string } = { sent: false };
    if (email !== '*') {
      const origin = process.env.CORS_ORIGIN?.split(',')[0]?.trim() || 'http://localhost:5173';
      const inviteUrl = `${origin}/invite/${token}`;
      emailDispatch = await this.emailService.sendMail(
        {
          to: email,
          subject: `Invitation to join organization as ${dto.role.replace(/_/g, ' ')}`,
          text: `${invitation.invitedBy.fullName} invited you to join their workspace on AI Operating System for Teams.\n\nAccept here: ${inviteUrl}`,
        },
        orgId,
      );
    }

    return { ...invitation, emailSent: emailDispatch.sent, emailReason: emailDispatch.reason };
  }

  async listInvitations(orgId: string) {
    return this.prisma.invitation.findMany({
      where: { organizationId: orgId },
      include: {
        invitedBy: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeInvitation(orgId: string, invitationId: string) {
    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, organizationId: orgId },
    });
    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    return this.prisma.invitation.update({
      where: { id: invitationId },
      data: { status: InvitationStatus.REVOKED },
    });
  }

  async getInvitationByToken(token: string) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { token },
      include: {
        organization: { select: { id: true, name: true, slug: true } },
        invitedBy: { select: { id: true, fullName: true } },
      },
    });
    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }
    if (invitation.status !== InvitationStatus.PENDING || invitation.expiresAt < new Date()) {
      throw new BadRequestException('Invitation is no longer valid or has expired');
    }
    return invitation;
  }

  async acceptInvitation(token: string, userId: string, userEmail: string) {
    const invitation = await this.getInvitationByToken(token);

    if (
      invitation.email !== '*' &&
      invitation.email.toLowerCase() !== userEmail.toLowerCase()
    ) {
      throw new ForbiddenException(
        `This invitation was issued for ${invitation.email}. Sign in with that email to accept it.`,
      );
    }

    const existingMember = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: invitation.organizationId,
          userId,
        },
      },
    });

    await this.prisma.$transaction(async (tx) => {
      if (!existingMember) {
        await tx.organizationMember.create({
          data: {
            organizationId: invitation.organizationId,
            userId,
            role: invitation.role,
          },
        });
      }

      if (invitation.email !== '*') {
        await tx.invitation.update({
          where: { id: invitation.id },
          data: {
            status: InvitationStatus.ACCEPTED,
            acceptedAt: new Date(),
          },
        });
      }
    });

    await this.activityService.record({
      organizationId: invitation.organizationId,
      actorId: userId,
      action: 'INVITATION_ACCEPTED',
      entityType: 'MEMBER',
      entityId: userId,
      summary: `Accepted invitation as ${invitation.role}`,
    });

    return {
      organizationId: invitation.organizationId,
      organizationName: invitation.organization.name,
      role: invitation.role,
    };
  }
}
