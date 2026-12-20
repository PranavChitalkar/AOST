import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IntegrationType, OrganizationRole } from '@prisma/client';
import { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../database/prisma.service';
import { CalendarIntegrationService } from './calendar-integration.service';
import {
  CreateGitHubLinkDto,
  SendTestEmailDto,
  SyncCalendarTaskDto,
  UpsertIntegrationConfigDto,
} from './dto/integrations.dto';
import { EmailIntegrationService } from './email-integration.service';
import { GitHubIntegrationService } from './github-integration.service';

@ApiTags('Integrations')
@Controller()
export class IntegrationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly githubService: GitHubIntegrationService,
    private readonly calendarService: CalendarIntegrationService,
    private readonly emailService: EmailIntegrationService,
  ) {}

  private maskConfig(config: Record<string, any>) {
    const cloned = { ...config };
    for (const secretKey of ['token', 'accessToken', 'smtpPass']) {
      if (typeof cloned[secretKey] === 'string' && cloned[secretKey].length > 0) {
        cloned[secretKey] = '••••••••';
      }
    }
    return cloned;
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard)
  @Get('organizations/:orgId/integrations')
  async listConfigs(@Param('orgId') orgId: string) {
    const [configs, emailStatus] = await Promise.all([
      this.prisma.integrationConfig.findMany({ where: { organizationId: orgId } }),
      this.emailService.getStatus(orgId),
    ]);

    const byType = new Map(configs.map((c) => [c.type, c]));
    return {
      integrations: Object.values(IntegrationType).map((type) => {
        const record = byType.get(type);
        return {
          type,
          enabled: record?.enabled ?? false,
          config: record?.config ? this.maskConfig(record.config as Record<string, any>) : {},
          hasWebhookSecret: Boolean(record?.webhookSecret),
          lastSyncedAt: record?.lastSyncedAt ?? null,
        };
      }),
      emailStatus,
    };
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard, RolesGuard)
  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Put('organizations/:orgId/integrations')
  async upsertConfig(
    @Param('orgId') orgId: string,
    @Body() dto: UpsertIntegrationConfigDto,
  ) {
    const existing = await this.prisma.integrationConfig.findUnique({
      where: { organizationId_type: { organizationId: orgId, type: dto.type } },
    });

    const prevConfig = (existing?.config as Record<string, any>) ?? {};
    const mergedConfig = { ...prevConfig, ...dto.config };
    // Preserve existing secrets if masked placeholder was sent back from UI
    for (const secretKey of ['token', 'accessToken', 'smtpPass']) {
      if (mergedConfig[secretKey] === '••••••••') {
        mergedConfig[secretKey] = prevConfig[secretKey];
      }
    }

    const saved = await this.prisma.integrationConfig.upsert({
      where: { organizationId_type: { organizationId: orgId, type: dto.type } },
      update: {
        enabled: dto.enabled,
        config: mergedConfig,
        ...(dto.webhookSecret !== undefined ? { webhookSecret: dto.webhookSecret } : {}),
      },
      create: {
        organizationId: orgId,
        type: dto.type,
        enabled: dto.enabled,
        config: mergedConfig,
        webhookSecret: dto.webhookSecret ?? null,
      },
    });

    return {
      type: saved.type,
      enabled: saved.enabled,
      config: this.maskConfig(saved.config as Record<string, any>),
      lastSyncedAt: saved.lastSyncedAt,
    };
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard, RolesGuard)
  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Post('organizations/:orgId/integrations/email/test')
  testEmail(@Param('orgId') orgId: string, @Body() dto: SendTestEmailDto) {
    return this.emailService.sendTestEmail(orgId, dto.to, dto.subject);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard)
  @Get('organizations/:orgId/integrations/github/links')
  listGitHubLinks(@Param('orgId') orgId: string, @Query('projectId') projectId?: string) {
    return this.githubService.listLinks(orgId, projectId);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard)
  @Post('organizations/:orgId/integrations/github/links')
  createGitHubLink(
    @Param('orgId') orgId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: CreateGitHubLinkDto,
  ) {
    return this.githubService.createLink(orgId, userId, orgRole, dto);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard)
  @Post('organizations/:orgId/integrations/github/links/:linkId/sync')
  syncGitHubLink(@Param('orgId') orgId: string, @Param('linkId') linkId: string) {
    return this.githubService.syncLink(orgId, linkId);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard)
  @Delete('organizations/:orgId/integrations/github/links/:linkId')
  removeGitHubLink(@Param('orgId') orgId: string, @Param('linkId') linkId: string) {
    return this.githubService.removeLink(orgId, linkId);
  }

  @Public()
  @Post('integrations/github/webhook/:orgId')
  githubWebhook(
    @Param('orgId') orgId: string,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Headers('x-github-event') event: string | undefined,
    @Body() body: Record<string, any>,
  ) {
    return this.githubService.handleWebhook(
      orgId,
      signature,
      event,
      JSON.stringify(body ?? {}),
      body,
    );
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard)
  @Get('organizations/:orgId/integrations/calendar/project/:projectId.ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  async downloadProjectIcs(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Res() res: Response,
  ) {
    const { filename, content } = await this.calendarService.generateProjectIcs(
      orgId,
      projectId,
      userId,
      orgRole,
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard)
  @Post('organizations/:orgId/integrations/calendar/push-task')
  pushTaskToCalendar(
    @Param('orgId') orgId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: SyncCalendarTaskDto,
  ) {
    return this.calendarService.pushTaskToGoogleCalendar(
      orgId,
      dto.projectId,
      dto.taskId,
      userId,
      orgRole,
    );
  }
}
