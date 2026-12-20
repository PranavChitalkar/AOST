import {
  ApprovalEntityType,
  ApprovalStatus,
  AuditSeverity,
  IntegrationType,
  InvitationStatus,
  NotificationType,
  OrganizationRole,
  Priority,
  PrismaClient,
  ProjectStatus,
  TaskStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';

const prisma = new PrismaClient();

interface SeedMemberSpec {
  email: string;
  fullName: string;
  jobTitle: string;
  role: OrganizationRole;
}

const KARMA_TEAM: SeedMemberSpec[] = [
  { email: 'pranav.deshmukh@karmatech.in', fullName: 'Pranav Deshmukh', jobTitle: 'Founder & VP Engineering', role: OrganizationRole.OWNER },
  { email: 'swayam.kulkarni@karmatech.in', fullName: 'Swayam Kulkarni', jobTitle: 'Platform Engineering Lead', role: OrganizationRole.ADMIN },
  { email: 'om.patil@karmatech.in', fullName: 'Om Patil', jobTitle: 'Principal Architect', role: OrganizationRole.ADMIN },
  { email: 'sahil.sharma@karmatech.in', fullName: 'Sahil Sharma', jobTitle: 'Senior Project Manager', role: OrganizationRole.PROJECT_MANAGER },
  { email: 'vikas.jadhav@karmatech.in', fullName: 'Vikas Jadhav', jobTitle: 'Technical Delivery Manager', role: OrganizationRole.PROJECT_MANAGER },
  { email: 'ananya.joshi@karmatech.in', fullName: 'Ananya Joshi', jobTitle: 'Product Manager', role: OrganizationRole.PROJECT_MANAGER },
  { email: 'rohan.chavan@karmatech.in', fullName: 'Rohan Chavan', jobTitle: 'Staff Backend Engineer', role: OrganizationRole.MEMBER },
  { email: 'sneha.sawant@karmatech.in', fullName: 'Sneha Sawant', jobTitle: 'Senior Frontend Engineer', role: OrganizationRole.MEMBER },
  { email: 'aditya.nair@karmatech.in', fullName: 'Aditya Nair', jobTitle: 'DevOps & SRE Engineer', role: OrganizationRole.MEMBER },
  { email: 'karthik.iyer@karmatech.in', fullName: 'Karthik Iyer', jobTitle: 'PostgreSQL Database Engineer', role: OrganizationRole.MEMBER },
  { email: 'neha.verma@karmatech.in', fullName: 'Neha Verma', jobTitle: 'QA Automation Lead', role: OrganizationRole.MEMBER },
  { email: 'siddharth.more@karmatech.in', fullName: 'Siddharth More', jobTitle: 'Full-Stack Developer', role: OrganizationRole.MEMBER },
  { email: 'pooja.gokhale@karmatech.in', fullName: 'Pooja Gokhale', jobTitle: 'UI/UX Product Designer', role: OrganizationRole.MEMBER },
  { email: 'aravind.reddy@karmatech.in', fullName: 'Aravind Reddy', jobTitle: 'Distributed Systems Engineer', role: OrganizationRole.MEMBER },
  { email: 'tanvi.bhat@karmatech.in', fullName: 'Tanvi Bhat', jobTitle: 'Security & Compliance Engineer', role: OrganizationRole.MEMBER },
  { email: 'ishaan.malhotra@karmatech.in', fullName: 'Ishaan Malhotra', jobTitle: 'AI & LLM Integration Engineer', role: OrganizationRole.MEMBER },
  { email: 'kavya.menon@karmatech.in', fullName: 'Kavya Menon', jobTitle: 'Backend API Developer', role: OrganizationRole.MEMBER },
  { email: 'nikhil.bansal@karmatech.in', fullName: 'Nikhil Bansal', jobTitle: 'Mobile & React Developer', role: OrganizationRole.MEMBER },
  { email: 'divya.agarwal@karmatech.in', fullName: 'Divya Agarwal', jobTitle: 'Data & Analytics Engineer', role: OrganizationRole.MEMBER },
  { email: 'tejas.shinde@karmatech.in', fullName: 'Tejas Shinde', jobTitle: 'Cloud Infrastructure Engineer', role: OrganizationRole.MEMBER },
  { email: 'rutuja.kale@karmatech.in', fullName: 'Rutuja Kale', jobTitle: 'Release & Test Engineer', role: OrganizationRole.MEMBER },
];

async function main() {
  console.log('Seeding AI Operating System for Teams with realistic Indian team dataset...');

  const passwordHash = await bcrypt.hash('Password123!', 10);

  const karmaUsers: Array<{ id: string; email: string; fullName: string; role: OrganizationRole }> = [];
  for (const spec of KARMA_TEAM) {
    const user = await prisma.user.upsert({
      where: { email: spec.email },
      update: { fullName: spec.fullName, jobTitle: spec.jobTitle },
      create: {
        email: spec.email,
        passwordHash,
        fullName: spec.fullName,
        jobTitle: spec.jobTitle,
      },
    });
    karmaUsers.push({ id: user.id, email: user.email, fullName: user.fullName, role: spec.role });
  }

  // Separate tenant user for strict cross-org isolation testing
  const outsider = await prisma.user.upsert({
    where: { email: 'meera.rao@deccanlabs.in' },
    update: {},
    create: {
      email: 'meera.rao@deccanlabs.in',
      passwordHash,
      fullName: 'Meera Rao',
      jobTitle: 'Director, Deccan Labs',
    },
  });

  const karmaOrg = await prisma.organization.upsert({
    where: { slug: 'karmatech-pune' },
    update: {},
    create: {
      name: 'KarmaTech Engineering Pune',
      slug: 'karmatech-pune',
      description: 'Enterprise SaaS engineering, payments, and AI delivery workspace.',
    },
  });

  const deccanOrg = await prisma.organization.upsert({
    where: { slug: 'deccan-labs' },
    update: {},
    create: {
      name: 'Deccan Labs',
      slug: 'deccan-labs',
      description: 'Independent tenant organization used to verify tenant data isolation.',
    },
  });

  for (const u of karmaUsers) {
    await prisma.organizationMember.upsert({
      where: { organizationId_userId: { organizationId: karmaOrg.id, userId: u.id } },
      update: { role: u.role },
      create: { organizationId: karmaOrg.id, userId: u.id, role: u.role },
    });
  }

  await prisma.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: deccanOrg.id, userId: outsider.id } },
    update: { role: OrganizationRole.OWNER },
    create: { organizationId: deccanOrg.id, userId: outsider.id, role: OrganizationRole.OWNER },
  });

  const existingProjects = await prisma.project.count({ where: { organizationId: karmaOrg.id } });
  if (existingProjects > 0) {
    console.log('KarmaTech projects already seeded. Skipping duplicate creation.');
    return;
  }

  const byFirstName = (name: string) => karmaUsers.find((u) => u.fullName.startsWith(name))!;
  const pranav = byFirstName('Pranav');
  const swayam = byFirstName('Swayam');
  const om = byFirstName('Om');
  const sahil = byFirstName('Sahil');
  const vikas = byFirstName('Vikas');
  const ananya = byFirstName('Ananya');
  const rohan = byFirstName('Rohan');
  const sneha = byFirstName('Sneha');
  const aditya = byFirstName('Aditya');
  const karthik = byFirstName('Karthik');
  const neha = byFirstName('Neha');
  const siddharth = byFirstName('Siddharth');
  const pooja = byFirstName('Pooja');
  const aravind = byFirstName('Aravind');
  const tanvi = byFirstName('Tanvi');
  const ishaan = byFirstName('Ishaan');
  const kavya = byFirstName('Kavya');
  const nikhil = byFirstName('Nikhil');
  const divya = byFirstName('Divya');
  const tejas = byFirstName('Tejas');
  const rutuja = byFirstName('Rutuja');

  const now = new Date();
  const day = (offset: number) => new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);

  // Project 1: Active Flagship Platform
  const portalProject = await prisma.project.create({
    data: {
      organizationId: karmaOrg.id,
      ownerId: sahil.id,
      name: 'UPI Merchant Settlement Portal',
      description:
        'Real-time merchant settlement dashboard with GST invoicing, webhook reconciliation, and role-based audit trails.',
      status: ProjectStatus.ACTIVE,
      priority: Priority.HIGH,
      startDate: day(-14),
      dueDate: day(24),
      members: {
        create: karmaUsers.slice(0, 14).map((u, idx) => ({
          userId: u.id,
          role: idx === 0 ? 'SPONSOR' : u.id === sahil.id ? 'LEAD' : 'CONTRIBUTOR',
        })),
      },
    },
  });

  // Project 2: Active Cloud Migration
  const infraProject = await prisma.project.create({
    data: {
      organizationId: karmaOrg.id,
      ownerId: vikas.id,
      name: 'Multi-Region Kubernetes & Redis Mesh',
      description:
        'Zero-downtime Socket.IO Redis adapter clustering and Prometheus + Grafana observability rollout.',
      status: ProjectStatus.ACTIVE,
      priority: Priority.URGENT,
      startDate: day(-7),
      dueDate: day(18),
      members: {
        create: [vikas, om, aditya, tejas, aravind, karthik, tanvi, rutuja].map((u) => ({
          userId: u.id,
          role: u.id === vikas.id ? 'LEAD' : 'CONTRIBUTOR',
        })),
      },
    },
  });

  // Project 3: Planned AI Initiative
  const aiProject = await prisma.project.create({
    data: {
      organizationId: karmaOrg.id,
      ownerId: ananya.id,
      name: 'Customer Support Copilot v2',
      description:
        'LangGraph-assisted triage workflow and ticket deflection dashboard for enterprise accounts.',
      status: ProjectStatus.PLANNED,
      priority: Priority.MEDIUM,
      startDate: day(4),
      dueDate: day(40),
      members: {
        create: [ananya, ishaan, divya, kavya, nikhil, pooja].map((u) => ({
          userId: u.id,
          role: u.id === ananya.id ? 'LEAD' : 'CONTRIBUTOR',
        })),
      },
    },
  });

  // Isolated Deccan Labs project
  await prisma.project.create({
    data: {
      organizationId: deccanOrg.id,
      ownerId: outsider.id,
      name: 'Deccan Confidential Fintech Engine',
      description: 'Tenant-isolated project invisible to KarmaTech Engineering Pune.',
      status: ProjectStatus.ACTIVE,
      priority: Priority.HIGH,
      startDate: day(-5),
      dueDate: day(25),
      members: { create: [{ userId: outsider.id, role: 'LEAD' }] },
    },
  });

  // Tasks for Portal Project (forming a rich DAG for CPM & Impact tests)
  const t1 = await prisma.task.create({
    data: {
      organizationId: karmaOrg.id,
      projectId: portalProject.id,
      createdById: sahil.id,
      assigneeId: om.id,
      title: 'Design PostgreSQL settlement ledger schema',
      description: 'Finalize partition keys, unique idempotency indexes, and Prisma migrations.',
      milestoneTitle: 'Phase 1: Core Architecture',
      priority: Priority.HIGH,
      status: TaskStatus.COMPLETED,
      startDate: day(-14),
      dueDate: day(-9),
      estimatedEffortHours: 12,
      completedAt: day(-10),
      position: 1,
    },
  });

  const t2 = await prisma.task.create({
    data: {
      organizationId: karmaOrg.id,
      projectId: portalProject.id,
      createdById: sahil.id,
      assigneeId: rohan.id,
      title: 'Implement NPCI & Razorpay webhook ingestion',
      description: 'Validate HMAC signatures and enqueue settlement updates idempotently.',
      milestoneTitle: 'Phase 2: Settlement Engine',
      priority: Priority.URGENT,
      status: TaskStatus.IN_PROGRESS,
      startDate: day(-8),
      dueDate: day(-1), // Intentionally overdue
      estimatedEffortHours: 18,
      position: 2,
    },
  });

  const t3 = await prisma.task.create({
    data: {
      organizationId: karmaOrg.id,
      projectId: portalProject.id,
      createdById: swayam.id,
      assigneeId: sneha.id,
      title: 'Build merchant payout React dashboard',
      description: 'Implement settlement filters, GST invoice download, and status badges.',
      milestoneTitle: 'Phase 2: Settlement Engine',
      priority: Priority.HIGH,
      status: TaskStatus.IN_REVIEW,
      startDate: day(-5),
      dueDate: day(4),
      estimatedEffortHours: 14,
      position: 3,
    },
  });

  const t4 = await prisma.task.create({
    data: {
      organizationId: karmaOrg.id,
      projectId: portalProject.id,
      createdById: sahil.id,
      assigneeId: karthik.id,
      title: 'Optimize daily payout reconciliation batch query',
      description: 'Add composite indexes and tune connection pool limits for peak traffic.',
      milestoneTitle: 'Phase 2: Settlement Engine',
      priority: Priority.HIGH,
      status: TaskStatus.BLOCKED,
      startDate: day(-1),
      dueDate: day(5),
      estimatedEffortHours: 10,
      position: 4,
    },
  });

  const t5 = await prisma.task.create({
    data: {
      organizationId: karmaOrg.id,
      projectId: portalProject.id,
      createdById: pranav.id,
      assigneeId: tanvi.id,
      title: 'RBI & PCI-DSS security audit checklist',
      description: 'Verify RBAC isolation, token rotation, and audit log CSV export.',
      milestoneTitle: 'Phase 3: Compliance & QA',
      priority: Priority.HIGH,
      status: TaskStatus.TODO,
      startDate: day(2),
      dueDate: day(10),
      estimatedEffortHours: 8,
      position: 5,
    },
  });

  const t6 = await prisma.task.create({
    data: {
      organizationId: karmaOrg.id,
      projectId: portalProject.id,
      createdById: sahil.id,
      assigneeId: neha.id,
      title: 'Execute end-to-end Playwright & Jest regression suite',
      description: 'Validate webhook replay, payout approvals, and cross-tenant isolation.',
      milestoneTitle: 'Phase 3: Compliance & QA',
      priority: Priority.MEDIUM,
      status: TaskStatus.TODO,
      startDate: day(8),
      dueDate: day(16),
      estimatedEffortHours: 12,
      position: 6,
    },
  });

  // Subtasks under t2
  await prisma.task.createMany({
    data: [
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        parentTaskId: t2.id,
        createdById: sahil.id,
        assigneeId: siddharth.id,
        title: 'Add webhook signature verification middleware',
        priority: Priority.HIGH,
        status: TaskStatus.COMPLETED,
        estimatedEffortHours: 4,
        completedAt: day(-3),
        position: 1,
      },
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        parentTaskId: t2.id,
        createdById: sahil.id,
        assigneeId: rohan.id,
        title: 'Implement exponential backoff retry queue',
        priority: Priority.MEDIUM,
        status: TaskStatus.IN_PROGRESS,
        estimatedEffortHours: 6,
        position: 2,
      },
    ],
  });

  // Tasks across remaining projects to involve all 21 KarmaTech team members
  await prisma.task.createMany({
    data: [
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        createdById: swayam.id,
        assigneeId: pooja.id,
        title: 'Finalize merchant onboarding Figma design tokens',
        priority: Priority.MEDIUM,
        status: TaskStatus.COMPLETED,
        completedAt: day(-6),
        estimatedEffortHours: 6,
        position: 7,
      },
      {
        organizationId: karmaOrg.id,
        projectId: infraProject.id,
        createdById: vikas.id,
        assigneeId: aditya.id,
        title: 'Provision Redis Sentinel cluster for Socket.IO adapter',
        priority: Priority.URGENT,
        status: TaskStatus.COMPLETED,
        completedAt: day(-2),
        estimatedEffortHours: 10,
        position: 1,
      },
      {
        organizationId: karmaOrg.id,
        projectId: infraProject.id,
        createdById: vikas.id,
        assigneeId: tejas.id,
        title: 'Configure Prometheus scrape targets & Grafana dashboards',
        priority: Priority.HIGH,
        status: TaskStatus.IN_PROGRESS,
        dueDate: day(3),
        estimatedEffortHours: 8,
        position: 2,
      },
      {
        organizationId: karmaOrg.id,
        projectId: infraProject.id,
        createdById: vikas.id,
        assigneeId: aravind.id,
        title: 'Load test horizontal WebSocket room broadcasting',
        priority: Priority.HIGH,
        status: TaskStatus.TODO,
        dueDate: day(7),
        estimatedEffortHours: 10,
        position: 3,
      },
      {
        organizationId: karmaOrg.id,
        projectId: infraProject.id,
        createdById: vikas.id,
        assigneeId: rutuja.id,
        title: 'Run failover drill across Mumbai & Hyderabad nodes',
        priority: Priority.MEDIUM,
        status: TaskStatus.TODO,
        dueDate: day(12),
        estimatedEffortHours: 6,
        position: 4,
      },
      {
        organizationId: karmaOrg.id,
        projectId: aiProject.id,
        createdById: ananya.id,
        assigneeId: ishaan.id,
        title: 'Implement LangGraph deterministic triage router',
        priority: Priority.HIGH,
        status: TaskStatus.IN_PROGRESS,
        dueDate: day(9),
        estimatedEffortHours: 12,
        position: 1,
      },
      {
        organizationId: karmaOrg.id,
        projectId: aiProject.id,
        createdById: ananya.id,
        assigneeId: kavya.id,
        title: 'Build ticket summary REST API endpoints',
        priority: Priority.MEDIUM,
        status: TaskStatus.TODO,
        dueDate: day(14),
        estimatedEffortHours: 8,
        position: 2,
      },
      {
        organizationId: karmaOrg.id,
        projectId: aiProject.id,
        createdById: ananya.id,
        assigneeId: nikhil.id,
        title: 'Build responsive Copilot chat drawer in React',
        priority: Priority.MEDIUM,
        status: TaskStatus.TODO,
        dueDate: day(18),
        estimatedEffortHours: 10,
        position: 3,
      },
      {
        organizationId: karmaOrg.id,
        projectId: aiProject.id,
        createdById: ananya.id,
        assigneeId: divya.id,
        title: 'Configure deflection rate & CSAT analytics pipeline',
        priority: Priority.LOW,
        status: TaskStatus.TODO,
        dueDate: day(22),
        estimatedEffortHours: 8,
        position: 4,
      },
    ],
  });

  // Critical path DAG in portalProject: t1 -> t2 -> t4 -> t6 (40h + 12h = 52h) and parallel t1 -> t3 -> t5 -> t6
  await prisma.taskDependency.createMany({
    data: [
      { organizationId: karmaOrg.id, projectId: portalProject.id, predecessorId: t1.id, successorId: t2.id },
      { organizationId: karmaOrg.id, projectId: portalProject.id, predecessorId: t1.id, successorId: t3.id },
      { organizationId: karmaOrg.id, projectId: portalProject.id, predecessorId: t2.id, successorId: t4.id },
      { organizationId: karmaOrg.id, projectId: portalProject.id, predecessorId: t3.id, successorId: t5.id },
      { organizationId: karmaOrg.id, projectId: portalProject.id, predecessorId: t4.id, successorId: t6.id },
      { organizationId: karmaOrg.id, projectId: portalProject.id, predecessorId: t5.id, successorId: t6.id },
    ],
  });

  await prisma.taskComment.createMany({
    data: [
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        taskId: t2.id,
        authorId: sahil.id,
        content: '@Rohan Chavan please share the updated retry latency benchmarks before @Pranav Deshmukh reviews the release gate.',
        mentionedIds: [rohan.id, pranav.id],
      },
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        taskId: t4.id,
        authorId: karthik.id,
        content: 'Blocked on webhook payload schema freeze from @Om Patil and @Rohan Chavan.',
        mentionedIds: [om.id, rohan.id],
      },
    ],
  });

  // GitHub Links
  await prisma.gitHubLink.createMany({
    data: [
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        taskId: t2.id,
        repoFullName: 'karmatech-india/settlement-portal',
        prNumber: 214,
        externalUrl: 'https://github.com/karmatech-india/settlement-portal/pull/214',
        externalStatus: 'open',
        title: 'feat(webhooks): verify NPCI HMAC-SHA256 & idempotent queue',
      },
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        taskId: t1.id,
        repoFullName: 'karmatech-india/settlement-portal',
        prNumber: 198,
        externalUrl: 'https://github.com/karmatech-india/settlement-portal/pull/198',
        externalStatus: 'merged',
        title: 'db(prisma): add settlement ledger partition indexes',
      },
    ],
  });

  // Multi-Step Approval Requests
  await prisma.approvalRequest.create({
    data: {
      organizationId: karmaOrg.id,
      projectId: portalProject.id,
      taskId: t5.id,
      requesterId: sahil.id,
      title: 'Production Cutover Gate — UPI Settlement Portal v2',
      description: 'Requires PM verification, Admin infra check, and Owner final sign-off.',
      entityType: ApprovalEntityType.PROJECT,
      entityId: portalProject.id,
      status: ApprovalStatus.IN_REVIEW,
      currentStep: 2,
      totalSteps: 3,
      steps: {
        create: [
          {
            stepOrder: 1,
            requiredRole: OrganizationRole.PROJECT_MANAGER,
            approverId: vikas.id,
            status: ApprovalStatus.APPROVED,
            comment: 'Scope & QA checklist verified with Neha.',
            decidedAt: day(-1),
          },
          {
            stepOrder: 2,
            requiredRole: OrganizationRole.ADMIN,
            status: ApprovalStatus.PENDING,
          },
          {
            stepOrder: 3,
            requiredRole: OrganizationRole.OWNER,
            status: ApprovalStatus.PENDING,
          },
        ],
      },
    },
  });

  // Integration Configs (disabled placeholders ready for admin credentials)
  await prisma.integrationConfig.createMany({
    data: [
      {
        organizationId: karmaOrg.id,
        type: IntegrationType.GITHUB,
        enabled: true,
        config: { defaultRepo: 'karmatech-india/settlement-portal' },
      },
      {
        organizationId: karmaOrg.id,
        type: IntegrationType.GOOGLE_CALENDAR,
        enabled: false,
        config: { calendarId: 'primary' },
      },
      {
        organizationId: karmaOrg.id,
        type: IntegrationType.EMAIL,
        enabled: false,
        config: { smtpPort: 587, smtpFrom: 'KarmaTech OS <no-reply@karmatech.in>' },
      },
    ],
  });

  // Notifications
  await prisma.notification.createMany({
    data: [
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        userId: rohan.id,
        type: NotificationType.USER_MENTIONED,
        title: 'Sahil Sharma mentioned you',
        message: 'You were mentioned on "Implement NPCI & Razorpay webhook ingestion".',
        entityType: 'TASK',
        entityId: t2.id,
      },
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        userId: rohan.id,
        type: NotificationType.TASK_OVERDUE,
        title: 'Task overdue',
        message: '"Implement NPCI & Razorpay webhook ingestion" passed its due date.',
        entityType: 'TASK',
        entityId: t2.id,
      },
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        userId: swayam.id,
        type: NotificationType.TASK_UPDATED,
        title: 'Approval awaiting Admin review',
        message: '"Production Cutover Gate — UPI Settlement Portal v2" is at Step 2 (ADMIN).',
        entityType: 'APPROVAL',
        entityId: portalProject.id,
      },
    ],
  });

  // Activity & Compliance Audit Logs
  await prisma.activityLog.createMany({
    data: [
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        actorId: pranav.id,
        action: 'ORGANIZATION_SEEDED',
        entityType: 'ORGANIZATION',
        entityId: karmaOrg.id,
        summary: 'Initialized KarmaTech Engineering Pune workspace with 21 members',
      },
      {
        organizationId: karmaOrg.id,
        projectId: portalProject.id,
        taskId: t1.id,
        actorId: om.id,
        action: 'TASK_COMPLETED',
        entityType: 'TASK',
        entityId: t1.id,
        summary: 'Completed "Design PostgreSQL settlement ledger schema"',
      },
      {
        organizationId: karmaOrg.id,
        projectId: infraProject.id,
        actorId: aditya.id,
        action: 'REDIS_CLUSTER_READY',
        entityType: 'PROJECT',
        entityId: infraProject.id,
        summary: 'Provisioned Redis Sentinel cluster for horizontal Socket.IO scaling',
      },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      {
        organizationId: karmaOrg.id,
        actorId: pranav.id,
        actorEmail: pranav.email,
        action: 'ORGANIZATION_CREATED',
        resourceType: 'ORGANIZATION',
        resourceId: karmaOrg.id,
        severity: AuditSeverity.INFO,
        afterState: { name: karmaOrg.name, memberCount: karmaUsers.length },
      },
      {
        organizationId: karmaOrg.id,
        actorId: swayam.id,
        actorEmail: swayam.email,
        action: 'MEMBER_ROLE_UPDATED',
        resourceType: 'ORGANIZATION_MEMBER',
        resourceId: sahil.id,
        severity: AuditSeverity.WARNING,
        beforeState: { role: 'MEMBER' },
        afterState: { role: 'PROJECT_MANAGER' },
      },
      {
        organizationId: karmaOrg.id,
        actorId: vikas.id,
        actorEmail: vikas.email,
        action: 'APPROVAL_STEP_APPROVED',
        resourceType: 'APPROVAL_REQUEST',
        resourceId: portalProject.id,
        severity: AuditSeverity.INFO,
        afterState: { stepOrder: 1, decision: 'APPROVED' },
      },
    ],
  });

  await prisma.invitation.create({
    data: {
      organizationId: karmaOrg.id,
      email: 'shubham.desai@karmatech.in',
      role: OrganizationRole.MEMBER,
      token: randomBytes(24).toString('hex'),
      status: InvitationStatus.PENDING,
      invitedById: pranav.id,
      expiresAt: day(7),
    },
  });

  console.log(`Seeded ${karmaUsers.length} KarmaTech members + 1 isolated Deccan Labs owner.`);
  console.log('Demo credentials (password for all accounts: Password123!):');
  console.log('  Owner:           pranav.deshmukh@karmatech.in');
  console.log('  Admin:           swayam.kulkarni@karmatech.in');
  console.log('  Admin:           om.patil@karmatech.in');
  console.log('  Project Manager: sahil.sharma@karmatech.in');
  console.log('  Project Manager: vikas.jadhav@karmatech.in');
  console.log('  Member:          rohan.chavan@karmatech.in');
  console.log('  Isolated Tenant: meera.rao@deccanlabs.in');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
