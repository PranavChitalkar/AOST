import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiPlannerPage } from '@/features/ai/AiPlannerPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { ProjectsListPage } from '@/features/projects/ProjectsListPage';
import { TaskTablePage } from '@/features/tasks/TaskTablePage';
import * as endpoints from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

function renderWithProviders(ui: ReactNode, initialEntries = ['/']) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Frontend Core Flows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'u1', email: 'owner@acme.dev', fullName: 'Elena Vance' },
      accessToken: 'token-123',
      refreshToken: 'refresh-123',
      activeOrganizationId: 'org-1',
      activeProjectId: 'proj-1',
    });
  });

  it('authenticates user on LoginPage and stores session', async () => {
    const user = userEvent.setup();
    const loginSpy = vi.spyOn(endpoints.authApi, 'login').mockResolvedValue({
      user: { id: 'u1', email: 'owner@acme.dev', fullName: 'Elena Vance' },
      accessToken: 'jwt-access',
      refreshToken: 'jwt-refresh',
    });

    renderWithProviders(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<div>Dashboard Loaded</div>} />
      </Routes>,
      ['/login'],
    );

    await user.type(screen.getByPlaceholderText('you@company.com'), 'owner@acme.dev');
    await user.type(screen.getByPlaceholderText('••••••••'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith({
        email: 'owner@acme.dev',
        password: 'Password123!',
      });
      expect(screen.getByText('Dashboard Loaded')).toBeInTheDocument();
    });
  });

  it('creates a new project on ProjectsListPage', async () => {
    const user = userEvent.setup();
    vi.spyOn(endpoints.orgApi, 'list').mockResolvedValue([
      {
        id: 'org-1',
        name: 'Acme',
        slug: 'acme',
        role: 'OWNER' as any,
        createdAt: new Date().toISOString(),
      },
    ]);
    vi.spyOn(endpoints.projectsApi, 'list').mockResolvedValue({ items: [], total: 0 });
    const createProjectSpy = vi.spyOn(endpoints.projectsApi, 'create').mockResolvedValue({
      id: 'proj-new',
      organizationId: 'org-1',
      ownerId: 'u1',
      name: 'Payments Rewrite',
      status: 'PLANNED' as any,
      priority: 'MEDIUM' as any,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      owner: { id: 'u1', fullName: 'Elena Vance', email: 'owner@acme.dev' },
    });

    renderWithProviders(<ProjectsListPage />);

    await waitFor(() => screen.getByRole('button', { name: /New Project/i }));
    await user.click(screen.getByRole('button', { name: /New Project/i }));

    await user.type(screen.getByPlaceholderText('e.g. Customer Portal v2'), 'Payments Rewrite');
    await user.click(screen.getByRole('button', { name: 'Create Project' }));

    await waitFor(() => {
      expect(createProjectSpy).toHaveBeenCalledWith(
        'org-1',
        expect.objectContaining({ name: 'Payments Rewrite' }),
      );
    });
  });

  it('creates and updates tasks on TaskTablePage', async () => {
    const user = userEvent.setup();
    vi.spyOn(endpoints.membersApi, 'list').mockResolvedValue([
      {
        id: 'm1',
        userId: 'u1',
        organizationId: 'org-1',
        role: 'OWNER' as any,
        joinedAt: new Date().toISOString(),
        user: { id: 'u1', email: 'owner@acme.dev', fullName: 'Elena Vance' },
      },
    ]);
    vi.spyOn(endpoints.tasksApi, 'list').mockResolvedValue({
      items: [
        {
          id: 't1',
          organizationId: 'org-1',
          projectId: 'proj-1',
          createdById: 'u1',
          title: 'Setup CI pipeline',
          priority: 'HIGH' as any,
          status: 'TODO' as any,
          position: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      total: 1,
    });
    const updateTaskSpy = vi.spyOn(endpoints.tasksApi, 'update').mockResolvedValue({} as any);
    const createTaskSpy = vi.spyOn(endpoints.tasksApi, 'create').mockResolvedValue({} as any);

    renderWithProviders(
      <Routes>
        <Route path="/projects/:projectId/tasks" element={<TaskTablePage />} />
      </Routes>,
      ['/projects/proj-1/tasks'],
    );

    await waitFor(() => expect(screen.getByText('Setup CI pipeline')).toBeInTheDocument());

    // Update task status inline
    const statusSelects = screen.getAllByDisplayValue('To Do');
    await user.selectOptions(statusSelects[0], 'IN_PROGRESS');
    await waitFor(() => {
      expect(updateTaskSpy).toHaveBeenCalledWith('org-1', 'proj-1', 't1', {
        status: 'IN_PROGRESS',
      });
    });

    // Open New Task dialog and create a task
    await user.click(screen.getByRole('button', { name: /New Task/i }));
    await user.type(screen.getByPlaceholderText('e.g. Build REST API endpoint'), 'Write API docs');
    await user.click(screen.getByRole('button', { name: 'Create Task' }));

    await waitFor(() => {
      expect(createTaskSpy).toHaveBeenCalledWith(
        'org-1',
        'proj-1',
        expect.objectContaining({ title: 'Write API docs' }),
      );
    });
  });

  it('generates, edits, and approves an AI project plan on AiPlannerPage', async () => {
    const user = userEvent.setup();
    vi.spyOn(endpoints.aiApi, 'status').mockResolvedValue({
      configured: true,
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      message: 'Connected',
    });
    vi.spyOn(endpoints.projectsApi, 'list').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(endpoints.aiApi, 'generatePlan').mockResolvedValue({
      projectTitle: 'E-Commerce MVP',
      summary: 'Storefront and payment checkout',
      requirements: ['Auth', 'Catalog', 'Stripe'],
      milestones: [{ title: 'M1', description: 'Foundation', dueDayOffset: 7 }],
      tasks: [
        {
          tempId: 'T1',
          title: 'Build Auth Module',
          description: 'JWT login and registration',
          milestoneTitle: 'M1',
          priority: 'HIGH' as any,
          estimatedHours: 8,
          startDayOffset: 0,
          dueDayOffset: 3,
          subtasks: [{ title: 'Hash passwords', estimatedHours: 2 }],
          dependsOnTempIds: [],
        },
      ],
    });
    const approveSpy = vi.spyOn(endpoints.aiApi, 'approvePlan').mockResolvedValue({
      project: { id: 'proj-ai-1', name: 'E-Commerce MVP' } as any,
      createdTaskCount: 1,
      createdSubtaskCount: 1,
      createdDependencyCount: 0,
    });

    renderWithProviders(
      <Routes>
        <Route path="/ai/planner" element={<AiPlannerPage />} />
        <Route path="/projects/:projectId" element={<div>Created AI Project View</div>} />
      </Routes>,
      ['/ai/planner'],
    );

    await user.type(
      screen.getByPlaceholderText(/We want to build an e-commerce website/i),
      'Build an e-commerce website with auth and payments',
    );
    await user.click(screen.getByRole('button', { name: 'Generate Plan' }));

    await waitFor(() => expect(screen.getByText('Editable Plan Preview')).toBeInTheDocument());

    const taskTitleInput = screen.getByDisplayValue('Build Auth Module');
    await user.clear(taskTitleInput);
    await user.type(taskTitleInput, 'Build OAuth2 & JWT Auth');

    await user.click(screen.getByRole('button', { name: /Approve & Create Tasks/i }));

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith(
        'org-1',
        expect.objectContaining({
          createNewProject: true,
          plan: expect.objectContaining({
            tasks: expect.arrayContaining([
              expect.objectContaining({ title: 'Build OAuth2 & JWT Auth' }),
            ]),
          }),
        }),
      );
      expect(screen.getByText('Created AI Project View')).toBeInTheDocument();
    });
  });
});
