import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IntegrationType, OrganizationRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { MetricsService } from '../metrics/metrics.service';
import { ProjectsService } from '../projects/projects.service';

@Injectable()
export class CalendarIntegrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly projectsService: ProjectsService,
    private readonly metricsService: MetricsService,
  ) {}

  private escapeIcs(text: string): string {
    return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  }

  private formatIcsDate(date: Date): string {
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  }

  async generateProjectIcs(
    orgId: string,
    projectId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ): Promise<{ filename: string; content: string }> {
    const project = await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const tasks = await this.prisma.task.findMany({
      where: {
        organizationId: orgId,
        projectId,
        dueDate: { not: null },
      },
      include: {
        assignee: { select: { fullName: true, email: true } },
      },
      orderBy: { dueDate: 'asc' },
    });

    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//AI Operating System for Teams//Project Schedule//EN',
      'CALSCALE:GREGORIAN',
      `X-WR-CALNAME:${this.escapeIcs(project.name)}`,
    ];

    if (project.dueDate) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:project-${project.id}@ai-team-os.local`,
        `DTSTAMP:${this.formatIcsDate(new Date())}`,
        `DTSTART:${this.formatIcsDate(project.dueDate)}`,
        `DTEND:${this.formatIcsDate(new Date(project.dueDate.getTime() + 60 * 60 * 1000))}`,
        `SUMMARY:${this.escapeIcs(`[Project Due] ${project.name}`)}`,
        `DESCRIPTION:${this.escapeIcs(project.description ?? '')}`,
        'END:VEVENT',
      );
    }

    for (const task of tasks) {
      if (!task.dueDate) continue;
      const start = task.startDate ?? task.dueDate;
      lines.push(
        'BEGIN:VEVENT',
        `UID:task-${task.id}@ai-team-os.local`,
        `DTSTAMP:${this.formatIcsDate(new Date())}`,
        `DTSTART:${this.formatIcsDate(start)}`,
        `DTEND:${this.formatIcsDate(task.dueDate)}`,
        `SUMMARY:${this.escapeIcs(`[${task.priority}] ${task.title}`)}`,
        `DESCRIPTION:${this.escapeIcs(
          `Status: ${task.status} | Assignee: ${task.assignee?.fullName ?? 'Unassigned'}\\n${task.description ?? ''}`,
        )}`,
        'END:VEVENT',
      );
    }

    lines.push('END:VCALENDAR');

    this.metricsService.integrationEventsTotal.inc({
      provider: 'google_calendar',
      action: 'export_ics',
      outcome: 'success',
    });

    const safeSlug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return {
      filename: `${safeSlug || 'project'}-schedule.ics`,
      content: lines.join('\r\n'),
    };
  }

  async pushTaskToGoogleCalendar(
    orgId: string,
    projectId: string,
    taskId: string,
    actorId: string,
    orgRole: OrganizationRole,
  ) {
    await this.projectsService.ensureProjectAccess(orgId, projectId, actorId, orgRole);

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, projectId, organizationId: orgId },
      include: { project: { select: { name: true } } },
    });
    if (!task) {
      throw new NotFoundException('Task not found in project');
    }
    if (!task.dueDate) {
      throw new BadRequestException('Task must have a due date before syncing to Google Calendar');
    }

    const record = await this.prisma.integrationConfig.findUnique({
      where: {
        organizationId_type: { organizationId: orgId, type: IntegrationType.GOOGLE_CALENDAR },
      },
    });
    const cfg = (record?.config as Record<string, any>) ?? {};
    const accessToken =
      (cfg.accessToken as string) ||
      this.configService.get<string>('integrations.googleAccessToken') ||
      '';
    const calendarId =
      (cfg.calendarId as string) ||
      this.configService.get<string>('integrations.googleCalendarId') ||
      'primary';

    if (!accessToken) {
      throw new ServiceUnavailableException(
        'Google Calendar OAuth access token is not configured. Use the .ics calendar export or save a Google Calendar access token in Integrations.',
      );
    }

    const startDate = task.startDate ?? new Date(task.dueDate.getTime() - 60 * 60 * 1000);
    const response = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: `[${task.project.name}] ${task.title}`,
          description: task.description ?? '',
          start: { dateTime: startDate.toISOString() },
          end: { dateTime: task.dueDate.toISOString() },
        }),
      },
    );

    if (!response.ok) {
      this.metricsService.integrationEventsTotal.inc({
        provider: 'google_calendar',
        action: 'push_event',
        outcome: 'error',
      });
      throw new BadRequestException(`Google Calendar API returned ${response.status}`);
    }

    const created = (await response.json()) as { id: string; htmlLink?: string };
    await this.prisma.integrationConfig.upsert({
      where: {
        organizationId_type: { organizationId: orgId, type: IntegrationType.GOOGLE_CALENDAR },
      },
      update: { lastSyncedAt: new Date() },
      create: {
        organizationId: orgId,
        type: IntegrationType.GOOGLE_CALENDAR,
        enabled: true,
        config: { calendarId },
        lastSyncedAt: new Date(),
      },
    });

    this.metricsService.integrationEventsTotal.inc({
      provider: 'google_calendar',
      action: 'push_event',
      outcome: 'success',
    });

    return { synced: true, eventId: created.id, htmlLink: created.htmlLink };
  }
}
