import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/layouts/AppLayout';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { InviteAcceptPage } from '@/features/auth/InviteAcceptPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { OrganizationSettingsPage } from '@/features/organizations/OrganizationSettingsPage';
import { TeamMembersPage } from '@/features/members/TeamMembersPage';
import { ProjectsListPage } from '@/features/projects/ProjectsListPage';
import { ProjectDetailsPage } from '@/features/projects/ProjectDetailsPage';
import { ProjectActivityPage } from '@/features/projects/ProjectActivityPage';
import { KanbanBoardPage } from '@/features/tasks/KanbanBoardPage';
import { TaskTablePage } from '@/features/tasks/TaskTablePage';
import { TaskDetailsPage } from '@/features/tasks/TaskDetailsPage';
import { DependencyGraphPage } from '@/features/dependencies/DependencyGraphPage';
import { AiPlannerPage } from '@/features/ai/AiPlannerPage';
import { AiAssistantPage } from '@/features/ai/AiAssistantPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { ApprovalsPage } from '@/features/approvals/ApprovalsPage';
import { AnalyticsAuditPage } from '@/features/analytics/AnalyticsAuditPage';
import { IntegrationsPage } from '@/features/integrations/IntegrationsPage';
import { useAuthStore } from '@/stores/auth.store';

function RequireAuth() {
  const accessToken = useAuthStore((s) => s.accessToken);
  if (!accessToken) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}

function GuestOnly() {
  const accessToken = useAuthStore((s) => s.accessToken);
  if (accessToken) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route path="/invite/:token" element={<InviteAcceptPage />} />

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/settings/organization" element={<OrganizationSettingsPage />} />
          <Route path="/team" element={<TeamMembersPage />} />
          <Route path="/projects" element={<ProjectsListPage />} />
          <Route path="/projects/:projectId" element={<ProjectDetailsPage />} />
          <Route path="/projects/:projectId/board" element={<KanbanBoardPage />} />
          <Route path="/projects/:projectId/tasks" element={<TaskTablePage />} />
          <Route path="/projects/:projectId/tasks/:taskId" element={<TaskDetailsPage />} />
          <Route path="/projects/:projectId/dependencies" element={<DependencyGraphPage />} />
          <Route path="/projects/:projectId/activity" element={<ProjectActivityPage />} />
          <Route path="/ai/planner" element={<AiPlannerPage />} />
          <Route path="/ai/assistant" element={<AiAssistantPage />} />
          <Route path="/approvals" element={<ApprovalsPage />} />
          <Route path="/analytics" element={<AnalyticsAuditPage />} />
          <Route path="/integrations" element={<IntegrationsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
