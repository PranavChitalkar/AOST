import {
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

async function main() {
  console.log('Seeding AI Operating System for Teams...');

  const passwordHash = await bcrypt.hash('Password123!', 10);

  const [owner, pm, engineer, outsider] = await Promise.all([
    prisma.user.upsert({
      where: { email: 'owner@acme.dev' },
      update: {},
      create: {
        email: 'owner@acme.dev',
        passwordHash,
        fullName: 'Elena Vance',
        jobTitle: 'VP of Engineering',
      },
    }),
    prisma.user.upsert({
      where: { email: 'pm@acme.dev' },
      update: {},
      create: {
        email: 'pm@acme.dev',
        passwordHash,
        fullName: 'Marcus Chen',
        jobTitle: 'Senior Project Manager',
      },
    }),
    prisma.user.upsert({
      where: { email: 'eng@acme.dev' },
      update: {},
      create: {
        email: 'eng@acme.dev',
        passwordHash,
        fullName: 'Priya Nair',
        jobTitle: 'Staff Full-Stack Engineer',
      },
    }),
    prisma.user.upsert({
      where: { email: 'outsider@northstar.dev' },
      update: {},
      create: {
        email: 'outsider@northstar.dev',
        passwordHash,
        fullName: 'David Miller',
        jobTitle: 'Founder, Northstar Labs',
      },
    }),
  ]);

  const acmeOrg = await prisma.organization.upsert({
    where: { slug: 'acme-product-studio' },
    update: {},
    create: {
      name: 'Acme Product Studio',
      slug: 'acme-product-studio',
      description: 'Core engineering and product delivery workspace.',
    },
  });

  const northstarOrg = await prisma.organization.upsert({
    where: { slug: 'northstar-labs' },
    update: {},
    create: {
      name: 'Northstar Labs',
      slug: 'northstar-labs',
      description: 'Independent tenant organization for isolation verification.',
    },
  });

  await Promise.all([
    prisma.organizationMember.upsert({
      where: { organizationId_userId: { organizationId: acmeOrg.id, userId: owner.id } },
      update: { role: OrganizationRole.OWNER },
      create: { organizationId: acmeOrg.id, userId: owner.id, role: OrganizationRole.OWNER },
    }),
    prisma.organizationMember.upsert({
      where: { organizationId_userId: { organizationId: acmeOrg.id, userId: pm.id } },
      update: { role: OrganizationRole.PROJECT_MANAGER },
      create: { organizationId: acmeOrg.id, userId: pm.id, role: OrganizationRole.PROJECT_MANAGER },
    }),
    prisma.organizationMember.upsert({
      where: { organizationId_userId: { organizationId: acmeOrg.id, userId: engineer.id } },
      update: { role: OrganizationRole.MEMBER },
      create: { organizationId: acmeOrg.id, userId: engineer.id, role: OrganizationRole.MEMBER },
    }),
    prisma.organizationMember.upsert({
      where: { organizationId_userId: { organizationId: northstarOrg.id, userId: outsider.id } },
      update: { role: OrganizationRole.OWNER },
      create: { organizationId: northstarOrg.id, userId: outsider.id, role: OrganizationRole.OWNER },
    }),
  ]);

  const existingProjects = await prisma.project.count({ where: { organizationId: acmeOrg.id } });
  if (existingProjects > 0) {
    console.log('Seed data already present. Skipping duplicate project creation.');
    return;
  }

  const now = new Date();
  const day = (offset: number) => new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);

  const coreProject = await prisma.project.create({
    data: {
      organizationId: acmeOrg.id,
      ownerId: pm.id,
      name: 'Customer Portal v2',
      description:
        'Next-generation self-service customer portal with SSO, billing analytics, and real-time support workflows.',
      status: ProjectStatus.ACTIVE,
      priority: Priority.HIGH,
      startDate: day(-14),
      dueDate: day(21),
      members: {
        create: [
          { userId: owner.id, role: 'SPONSOR' },
          { userId: pm.id, role: 'LEAD' },
          { userId: engineer.id, role: 'CONTRIBUTOR' },
        ],
      },
    },
  });

  await prisma.project.create({
    data: {
      organizationId: acmeOrg.id,
      ownerId: owner.id,
      name: 'SOC2 Compliance Readiness',
      description: 'Security controls, audit trails, and access review automation.',
      status: ProjectStatus.PLANNED,
      priority: Priority.MEDIUM,
      startDate: day(5),
      dueDate: day(45),
      members: {
        create: [
          { userId: owner.id, role: 'LEAD' },
          { userId: pm.id, role: 'CONTRIBUTOR' },
        ],
      },
    },
  });

  await prisma.project.create({
    data: {
      organizationId: northstarOrg.id,
      ownerId: outsider.id,
      name: 'Northstar Confidential Roadmap',
      description: 'Private Northstar project that Acme users must never see.',
      status: ProjectStatus.ACTIVE,
      priority: Priority.URGENT,
      startDate: day(-3),
      dueDate: day(30),
      members: {
        create: [{ userId: outsider.id, role: 'LEAD' }],
      },
    },
  });

  const task1 = await prisma.task.create({
    data: {
      organizationId: acmeOrg.id,
      projectId: coreProject.id,
      createdById: pm.id,
      assigneeId: engineer.id,
      title: 'Finalize authentication & SSO architecture',
      description: 'Define OAuth2/OIDC flow, JWT rotation, and session persistence contracts.',
      milestoneTitle: 'Phase 1: Foundation',
      priority: Priority.HIGH,
      status: TaskStatus.COMPLETED,
      startDate: day(-14),
      dueDate: day(-7),
      estimatedEffortHours: 12,
      completedAt: day(-8),
      position: 1,
    },
  });

  const task2 = await prisma.task.create({
    data: {
      organizationId: acmeOrg.id,
      projectId: coreProject.id,
      createdById: pm.id,
      assigneeId: engineer.id,
      title: 'Implement billing webhook ingestion service',
      description: 'Process Stripe invoice events idempotently and update subscription status.',
      milestoneTitle: 'Phase 2: Core Services',
      priority: Priority.URGENT,
      status: TaskStatus.IN_PROGRESS,
      startDate: day(-6),
      dueDate: day(-1), // Intentionally overdue
      estimatedEffortHours: 16,
      position: 2,
    },
  });

  const task3 = await prisma.task.create({
    data: {
      organizationId: acmeOrg.id,
      projectId: coreProject.id,
      createdById: pm.id,
      assigneeId: pm.id,
      title: 'Build usage analytics dashboard API',
      description: 'Expose aggregated seat and API consumption endpoints for portal charts.',
      milestoneTitle: 'Phase 2: Core Services',
      priority: Priority.HIGH,
      status: TaskStatus.BLOCKED,
      startDate: day(0),
      dueDate: day(6),
      estimatedEffortHours: 14,
      position: 3,
    },
  });

  const task4 = await prisma.task.create({
    data: {
      organizationId: acmeOrg.id,
      projectId: coreProject.id,
      createdById: owner.id,
      assigneeId: engineer.id,
      title: 'End-to-end integration & QA sign-off',
      description: 'Execute regression suite across auth, billing, and portal views before launch.',
      milestoneTitle: 'Phase 3: Launch',
      priority: Priority.MEDIUM,
      status: TaskStatus.TODO,
      startDate: day(7),
      dueDate: day(15),
      estimatedEffortHours: 10,
      position: 4,
    },
  });

  // Subtasks under task2
  await prisma.task.createMany({
    data: [
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        parentTaskId: task2.id,
        createdById: pm.id,
        assigneeId: engineer.id,
        title: 'Verify webhook signature middleware',
        description: 'Validate HMAC headers and reject stale timestamps.',
        priority: Priority.HIGH,
        status: TaskStatus.COMPLETED,
        estimatedEffortHours: 4,
        completedAt: day(-2),
        position: 1,
      },
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        parentTaskId: task2.id,
        createdById: pm.id,
        assigneeId: engineer.id,
        title: 'Add dead-letter retry worker',
        description: 'Persist failed webhook payloads for deterministic replay.',
        priority: Priority.MEDIUM,
        status: TaskStatus.IN_PROGRESS,
        estimatedEffortHours: 6,
        position: 2,
      },
    ],
  });

  // Dependencies: task1 -> task2 -> task3 -> task4
  await prisma.taskDependency.createMany({
    data: [
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        predecessorId: task1.id,
        successorId: task2.id,
      },
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        predecessorId: task2.id,
        successorId: task3.id,
      },
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        predecessorId: task3.id,
        successorId: task4.id,
      },
    ],
  });

  await prisma.taskComment.create({
    data: {
      organizationId: acmeOrg.id,
      projectId: coreProject.id,
      taskId: task2.id,
      authorId: pm.id,
      content: '@Priya Nair how is the retry worker progressing? @Elena Vance needs an ETA for Phase 2.',
      mentionedIds: [engineer.id, owner.id],
    },
  });

  await prisma.notification.createMany({
    data: [
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        userId: engineer.id,
        type: NotificationType.USER_MENTIONED,
        title: 'Marcus Chen mentioned you',
        message: 'You were mentioned on "Implement billing webhook ingestion service".',
        entityType: 'TASK',
        entityId: task2.id,
      },
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        userId: engineer.id,
        type: NotificationType.TASK_OVERDUE,
        title: 'Task overdue',
        message: '"Implement billing webhook ingestion service" passed its due date.',
        entityType: 'TASK',
        entityId: task2.id,
      },
    ],
  });

  await prisma.activityLog.createMany({
    data: [
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        actorId: pm.id,
        action: 'PROJECT_CREATED',
        entityType: 'PROJECT',
        entityId: coreProject.id,
        summary: 'Created project "Customer Portal v2"',
      },
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        taskId: task1.id,
        actorId: engineer.id,
        action: 'TASK_COMPLETED',
        entityType: 'TASK',
        entityId: task1.id,
        summary: 'Completed task "Finalize authentication & SSO architecture"',
      },
      {
        organizationId: acmeOrg.id,
        projectId: coreProject.id,
        taskId: task2.id,
        actorId: pm.id,
        action: 'COMMENT_ADDED',
        entityType: 'TASK',
        entityId: task2.id,
        summary: 'Commented on "Implement billing webhook ingestion service"',
      },
    ],
  });

  await prisma.invitation.create({
    data: {
      organizationId: acmeOrg.id,
      email: 'new.designer@acme.dev',
      role: OrganizationRole.MEMBER,
      token: randomBytes(24).toString('hex'),
      status: InvitationStatus.PENDING,
      invitedById: owner.id,
      expiresAt: day(7),
    },
  });

  console.log('Seed completed successfully.');
  console.log('Demo credentials:');
  console.log('  Owner:    owner@acme.dev / Password123!');
  console.log('  PM:       pm@acme.dev / Password123!');
  console.log('  Member:   eng@acme.dev / Password123!');
  console.log('  Outsider: outsider@northstar.dev / Password123!');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
