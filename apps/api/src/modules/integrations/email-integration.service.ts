import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IntegrationType } from '@prisma/client';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../../database/prisma.service';
import { MetricsService } from '../metrics/metrics.service';

export interface EmailSendResult {
  sent: boolean;
  messageId?: string;
  reason?: string;
}

@Injectable()
export class EmailIntegrationService {
  private readonly logger = new Logger(EmailIntegrationService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly metricsService: MetricsService,
  ) {}

  private async resolveSmtpConfig(orgId?: string) {
    let orgConfig: Record<string, any> = {};
    if (orgId) {
      const record = await this.prisma.integrationConfig.findUnique({
        where: { organizationId_type: { organizationId: orgId, type: IntegrationType.EMAIL } },
      });
      if (record?.enabled && record.config && typeof record.config === 'object') {
        orgConfig = record.config as Record<string, any>;
      }
    }

    const host = (orgConfig.smtpHost as string) || this.configService.get<string>('integrations.smtpHost') || '';
    const port = Number(orgConfig.smtpPort || this.configService.get<number>('integrations.smtpPort') || 587);
    const secure =
      typeof orgConfig.smtpSecure === 'boolean'
        ? orgConfig.smtpSecure
        : Boolean(this.configService.get<boolean>('integrations.smtpSecure'));
    const user = (orgConfig.smtpUser as string) || this.configService.get<string>('integrations.smtpUser') || '';
    const pass = (orgConfig.smtpPass as string) || this.configService.get<string>('integrations.smtpPass') || '';
    const from =
      (orgConfig.smtpFrom as string) ||
      this.configService.get<string>('integrations.smtpFrom') ||
      'AI Team OS <no-reply@ai-team-os.local>';

    return { host, port, secure, user, pass, from };
  }

  async getStatus(orgId: string) {
    const cfg = await this.resolveSmtpConfig(orgId);
    return {
      configured: cfg.host.trim().length > 0,
      host: cfg.host || null,
      port: cfg.port,
      from: cfg.from,
    };
  }

  async sendMail(
    options: { to: string; subject: string; text: string; html?: string },
    orgId?: string,
  ): Promise<EmailSendResult> {
    const cfg = await this.resolveSmtpConfig(orgId);
    if (!cfg.host.trim()) {
      return {
        sent: false,
        reason: 'SMTP is not configured (set SMTP_HOST or configure Email Integration in Organization Settings).',
      };
    }

    try {
      const transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        ...(cfg.user ? { auth: { user: cfg.user, pass: cfg.pass } } : {}),
      });

      const info = await transporter.sendMail({
        from: cfg.from,
        to: options.to,
        subject: options.subject,
        text: options.text,
        html: options.html,
      });

      this.metricsService.integrationEventsTotal.inc({
        provider: 'email',
        action: 'send',
        outcome: 'success',
      });
      return { sent: true, messageId: info.messageId };
    } catch (err) {
      this.metricsService.integrationEventsTotal.inc({
        provider: 'email',
        action: 'send',
        outcome: 'error',
      });
      this.logger.warn(`Email dispatch failed: ${(err as Error).message}`);
      return { sent: false, reason: (err as Error).message };
    }
  }

  async sendTestEmail(orgId: string, to: string, subject?: string) {
    const status = await this.getStatus(orgId);
    if (!status.configured) {
      throw new ServiceUnavailableException(
        'SMTP server is not configured. Provide SMTP_HOST or save Email integration settings first.',
      );
    }

    const res = await this.sendMail(
      {
        to,
        subject: subject || 'AI Operating System for Teams — SMTP Test',
        text: 'This is a verification email confirming your SMTP integration is working.',
      },
      orgId,
    );

    if (!res.sent) {
      throw new ServiceUnavailableException(`Failed to send test email: ${res.reason}`);
    }

    return res;
  }
}
