import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IntegrationType, OrganizationRole, TaskStatus } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { MetricsService } from '../metrics/metrics.service';
import { ProjectsService } from '../projects/projects.service';
import { CreateGitHubLinkDto } from './dto/integrations.dto';

@Injectable()
export class GitHubIntegrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly projectsService: ProjectsService,
    private readonly activityService: ActivityService,
    private readonly metricsService: MetricsService,
  ) {}

  private async resolveGitHubConfig(orgId: string) {
    const record = await this.prisma.integrationConfig.findUnique({
      where: { organizationId_type: { organizationId: orgId, type: IntegrationType.GITHUB } },
    });
    const cfg = (record?.config as Record<string, any>) ?? {};
    const token = (cfg.token as string) || this.configService.get<string>('integrations.githubToken') || '';
    const webhookSecret =
      record?.webhookSecret || this.configService.get<string>('integrations.githubWebhookSecret') || '';

    return {
      enabled: record?.enabled ?? token.length > 0,
      defaultRepo: (cfg.defaultRepo as string) || '',
      token,
      webhookSecret,
    };
  }

  async listLinks(orgId: string, projectId?: string) {
    return this.prisma.gitHubLink.findMany({
      where: {
        organizationId: orgId,
        ...(projectId ? { projectId } : {}),
      },
      include: {
        project: { select: { id: true, name: true } },
        task: { select: { id: true, title: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createLink(
    orgId: string,
    actorId: string,
    orgRole: OrganizationRole,
    dto: CreateGitHubLinkDto,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, dto.projectId, actorId, orgRole);

    if (!dto.issueNumber && !dto.prNumber) {
      throw new BadRequestException('Provide either an issueNumber or prNumber to link');
    }

    if (dto.taskId) {
      const task = await this.prisma.task.findFirst({
        where: { id: dto.taskId, projectId: dto.projectId, organizationId: orgId },
      });
      if (!task) {
        throw new BadRequestException('Task not found in the specified project');
      }
    }

    const repo = dto.repoFullName.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '');
    const kind = dto.prNumber ? 'pull' : 'issues';
    const num = dto.prNumber ?? dto.issueNumber!;
    const externalUrl = `https://github.com/${repo}/${kind}/${num}`;
    let externalStatus = 'open';
    let title = dto.title?.trim() || `${dto.prNumber ? 'PR' : 'Issue'} #${num} (${repo})`;
    let lastSyncedAt: Date | null = null;

    // Fetch live metadata from GitHub REST API if reachable/configured
    const ghCfg = await this.resolveGitHubConfig(orgId);
    if (ghCfg.token) {
      try {
        const apiPath = dto.prNumber ? 'pulls' : 'issues';
        const res = await fetch(`https://api.github.com/repos/${repo}/${apiPath}/${num}`, {
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${ghCfg.token}`,
            'User-Agent': 'ai-operating-system-for-teams',
          },
        });
        if (res.ok) {
          const data = (await res.json()) as { title?: string; state?: string; merged?: boolean };
          title = data.title || title;
          externalStatus = data.merged ? 'merged' : (data.state ?? externalStatus);
          lastSyncedAt = new Date();
        }
      } catch {
        // Keep link creation resilient if outbound network/API fails
      }
    }

    const link = await this.prisma.gitHubLink.create({
      data: {
        organizationId: orgId,
        projectId: dto.projectId,
        taskId: dto.taskId ?? null,
        repoFullName: repo,
        issueNumber: dto.issueNumber ?? null,
        prNumber: dto.prNumber ?? null,
        externalUrl,
        externalStatus,
        title,
        lastSyncedAt,
      },
      include: {
        project: { select: { id: true, name: true } },
        task: { select: { id: true, title: true, status: true } },
      },
    });

    await this.activityService.record({
      organizationId: orgId,
      projectId: dto.projectId,
      taskId: dto.taskId ?? null,
      actorId,
      action: 'GITHUB_LINK_CREATED',
      entityType: 'GITHUB_LINK',
      entityId: link.id,
      summary: `Linked GitHub ${dto.prNumber ? 'PR' : 'Issue'} #${num} in ${repo}`,
    });

    this.metricsService.integrationEventsTotal.inc({
      provider: 'github',
      action: 'link',
      outcome: 'success',
    });

    return link;
  }

  async syncLink(orgId: string, linkId: string) {
    const link = await this.prisma.gitHubLink.findFirst({
      where: { id: linkId, organizationId: orgId },
    });
    if (!link) {
      throw new NotFoundException('GitHub link not found');
    }

    const ghCfg = await this.resolveGitHubConfig(orgId);
    if (!ghCfg.token) {
      throw new ServiceUnavailableException(
        'GitHub personal access token is not configured for this organization.',
      );
    }

    const num = link.prNumber ?? link.issueNumber;
    const apiPath = link.prNumber ? 'pulls' : 'issues';
    const res = await fetch(`https://api.github.com/repos/${link.repoFullName}/${apiPath}/${num}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${ghCfg.token}`,
        'User-Agent': 'ai-operating-system-for-teams',
      },
    });

    if (!res.ok) {
      throw new BadRequestException(`GitHub API returned ${res.status}`);
    }

    const data = (await res.json()) as { title?: string; state?: string; merged?: boolean };
    const nextStatus = data.merged ? 'merged' : (data.state ?? link.externalStatus);

    return this.prisma.gitHubLink.update({
      where: { id: link.id },
      data: {
        title: data.title ?? link.title,
        externalStatus: nextStatus,
        lastSyncedAt: new Date(),
      },
    });
  }

  async removeLink(orgId: string, linkId: string) {
    const existing = await this.prisma.gitHubLink.findFirst({
      where: { id: linkId, organizationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('GitHub link not found');
    }
    await this.prisma.gitHubLink.delete({ where: { id: linkId } });
    return { success: true };
  }

  async handleWebhook(
    orgId: string,
    signatureHeader: string | undefined,
    eventHeader: string | undefined,
    rawBody: string,
    payload: Record<string, any>,
  ) {
    const ghCfg = await this.resolveGitHubConfig(orgId);
    if (ghCfg.webhookSecret) {
      if (!signatureHeader) {
        throw new ForbiddenException('Missing X-Hub-Signature-256 header');
      }
      const expected =
        'sha256=' + createHmac('sha256', ghCfg.webhookSecret).update(rawBody).digest('hex');
      const sigBuf = Buffer.from(signatureHeader);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
        throw new ForbiddenException('Invalid GitHub webhook signature');
      }
    }

    const repoFullName: string | undefined = payload?.repository?.full_name;
    const action: string | undefined = payload?.action;
    const pr = payload?.pull_request;
    const issue = payload?.issue;
    const num: number | undefined = pr?.number ?? issue?.number;

    if (!repoFullName || !num) {
      return { processed: false, reason: 'Unsupported GitHub webhook payload' };
    }

    const nextExternalStatus = pr?.merged
      ? 'merged'
      : (pr?.state ?? issue?.state ?? (action === 'closed' ? 'closed' : 'open'));

    const matchingLinks = await this.prisma.gitHubLink.findMany({
      where: {
        organizationId: orgId,
        repoFullName,
        OR: [{ prNumber: num }, { issueNumber: num }],
      },
    });

    for (const link of matchingLinks) {
      await this.prisma.gitHubLink.update({
        where: { id: link.id },
        data: {
          externalStatus: nextExternalStatus,
          title: pr?.title ?? issue?.title ?? link.title,
          lastSyncedAt: new Date(),
        },
      });

      if ((nextExternalStatus === 'closed' || nextExternalStatus === 'merged') && link.taskId) {
        await this.prisma.task.updateMany({
          where: { id: link.taskId, organizationId: orgId },
          data: { status: TaskStatus.COMPLETED, completedAt: new Date() },
        });
      }
    }

    this.metricsService.integrationEventsTotal.inc({
      provider: 'github',
      action: eventHeader ?? 'webhook',
      outcome: 'success',
    });

    return { processed: true, updatedLinks: matchingLinks.length, status: nextExternalStatus };
  }
}
