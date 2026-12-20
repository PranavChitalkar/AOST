import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApprovalStatus, OrganizationRole, TaskStatus } from '@prisma/client';
import { createHmac } from 'crypto';
import { ApprovalsService } from '../modules/approvals/approvals.service';
import { DependenciesService } from '../modules/dependencies/dependencies.service';
import { CalendarIntegrationService } from '../modules/integrations/calendar-integration.service';
import { GitHubIntegrationService } from '../modules/integrations/github-integration.service';
import { MetricsService } from '../modules/metrics/metrics.service';

describe('Post-MVP Features (CPM, Approvals, Integrations, Prometheus)', () => {
  const mockActivity = { record: jest.fn().mockResolvedValue({}) };
  const mockAudit = { record: jest.fn().mockResolvedValue({}) };
  const mockNotifications = { create: jest.fn().mockResolvedValue({}) };
  const mockGateway = { emitToProject: jest.fn(), emitToUser: jest.fn() };
  const mockProjects = {
    ensureProjectAccess: jest.fn().mockResolvedValue({
      id: 'proj-1',
      name: 'UPI Settlement Portal',
      description: 'Portal project',
      dueDate: new Date('2026-12-30T10:00:00Z'),
    }),
  };

  beforeEach(() => jest.clearAllMocks());

  it('computes Critical Path Method (CPM) forward/backward pass and slack accurately', () => {
    const depService = new DependenciesService(
      {} as any,
      mockProjects as any,
      mockActivity as any,
      mockGateway as any,
    );

    // Parallel branches:
    // A (10h) -> B (20h) -> D (10h) = 40h (CRITICAL, 0h slack)
    // A (10h) -> C (5h)  -> D (10h) = 25h (15h slack on C)
    const cpm = depService.computeCriticalPath(
      [
        { id: 'A', title: 'Schema', status: TaskStatus.COMPLETED, priority: 'HIGH', estimatedEffortHours: 10, assignee: null },
        { id: 'B', title: 'Webhooks', status: TaskStatus.IN_PROGRESS, priority: 'URGENT', estimatedEffortHours: 20, assignee: null },
        { id: 'C', title: 'Docs', status: TaskStatus.TODO, priority: 'LOW', estimatedEffortHours: 5, assignee: null },
        { id: 'D', title: 'QA', status: TaskStatus.TODO, priority: 'MEDIUM', estimatedEffortHours: 10, assignee: null },
      ],
      [
        { predecessorId: 'A', successorId: 'B' },
        { predecessorId: 'A', successorId: 'C' },
        { predecessorId: 'B', successorId: 'D' },
        { predecessorId: 'C', successorId: 'D' },
      ],
    );

    expect(cpm.projectDurationHours).toBe(40);
    expect(cpm.criticalTaskIds).toEqual(['A', 'B', 'D']);
    const taskC = cpm.schedule.find((s) => s.id === 'C')!;
    expect(taskC.slackHours).toBe(15);
    expect(taskC.isCritical).toBe(false);
  });

  it('enforces role checks and advances multi-step Approval Workflows', async () => {
    const mockTx = {
      approvalStep: { update: jest.fn().mockResolvedValue({}) },
      approvalRequest: {
        update: jest.fn().mockResolvedValue({
          id: 'req-1',
          status: ApprovalStatus.IN_REVIEW,
          currentStep: 2,
          totalSteps: 2,
        }),
      },
    };
    const mockPrisma = {
      approvalRequest: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'req-1',
          organizationId: 'org-1',
          projectId: 'proj-1',
          taskId: null,
          requesterId: 'sahil',
          title: 'Release Sign-off',
          status: ApprovalStatus.PENDING,
          currentStep: 1,
          totalSteps: 2,
          steps: [
            { id: 's1', stepOrder: 1, requiredRole: OrganizationRole.PROJECT_MANAGER, status: ApprovalStatus.PENDING },
            { id: 's2', stepOrder: 2, requiredRole: OrganizationRole.ADMIN, status: ApprovalStatus.PENDING },
          ],
        }),
      },
      $transaction: jest.fn().mockImplementation((cb) => cb(mockTx)),
    };

    const approvals = new ApprovalsService(
      mockPrisma as any,
      mockActivity as any,
      mockAudit as any,
      mockNotifications as any,
    );

    // Regular MEMBER cannot approve step 1 (requires PROJECT_MANAGER or higher)
    await expect(
      approvals.decide('org-1', 'req-1', 'rohan', 'rohan@karmatech.in', OrganizationRole.MEMBER, {
        decision: ApprovalStatus.APPROVED,
      }),
    ).rejects.toThrow(ForbiddenException);

    // PROJECT_MANAGER approves step 1 -> advances to step 2
    const updated = await approvals.decide(
      'org-1',
      'req-1',
      'vikas',
      'vikas@karmatech.in',
      OrganizationRole.PROJECT_MANAGER,
      { decision: ApprovalStatus.APPROVED, comment: 'Verified QA' },
    );

    expect(updated.status).toBe(ApprovalStatus.IN_REVIEW);
    expect(updated.currentStep).toBe(2);
    expect(mockAudit.record).toHaveBeenCalled();
  });

  it('verifies GitHub webhook HMAC signature and closes linked tasks on PR merge', async () => {
    const secret = 'test-webhook-secret';
    const payload = {
      action: 'closed',
      repository: { full_name: 'karmatech-india/settlement-portal' },
      pull_request: { number: 214, state: 'closed', merged: true, title: 'feat: webhooks' },
    };
    const rawBody = JSON.stringify(payload);
    const validSig = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');

    const mockPrisma = {
      integrationConfig: {
        findUnique: jest.fn().mockResolvedValue({ webhookSecret: secret, config: {} }),
      },
      gitHubLink: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'link-1', taskId: 'task-2', title: 'Old title' },
        ]),
        update: jest.fn().mockResolvedValue({}),
      },
      task: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const metrics = new MetricsService();
    const ghService = new GitHubIntegrationService(
      mockPrisma as any,
      { get: () => '' } as unknown as ConfigService,
      mockProjects as any,
      mockActivity as any,
      metrics,
    );

    await expect(
      ghService.handleWebhook('org-1', 'sha256=bad', 'pull_request', rawBody, payload),
    ).rejects.toThrow(ForbiddenException);

    const result = await ghService.handleWebhook('org-1', validSig, 'pull_request', rawBody, payload);
    expect(result).toEqual({ processed: true, updatedLinks: 1, status: 'merged' });
    expect(mockPrisma.task.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'task-2', organizationId: 'org-1' },
        data: expect.objectContaining({ status: TaskStatus.COMPLETED }),
      }),
    );
  });

  it('exports RFC 5545 .ics calendar feed and exposes Prometheus metrics', async () => {
    const metrics = new MetricsService();
    metrics.activeWebsocketConnections.inc();
    const promText = await metrics.getMetrics();
    expect(promText).toContain('aios_websocket_connections_active{service="ai-operating-system-api"} 1');
    expect(promText).toContain('aios_http_requests_total');

    const mockPrisma = {
      task: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 't1',
            title: 'Deploy Redis Sentinel',
            description: 'Cluster setup',
            priority: 'HIGH',
            status: 'IN_PROGRESS',
            startDate: new Date('2026-12-20T09:00:00Z'),
            dueDate: new Date('2026-12-21T17:00:00Z'),
            assignee: { fullName: 'Aditya Nair', email: 'aditya.nair@karmatech.in' },
          },
        ]),
      },
    };

    const calService = new CalendarIntegrationService(
      mockPrisma as any,
      { get: () => '' } as unknown as ConfigService,
      mockProjects as any,
      metrics,
    );

    const ics = await calService.generateProjectIcs('org-1', 'proj-1', 'u1', OrganizationRole.OWNER);
    expect(ics.filename).toContain('.ics');
    expect(ics.content).toContain('BEGIN:VCALENDAR');
    expect(ics.content).toContain('Deploy Redis Sentinel');
    expect(ics.content).toContain('END:VCALENDAR');
  });
});
