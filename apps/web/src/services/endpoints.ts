import { apiClient } from './api';
import type {
  ActivityItem,
  AiProjectPlan,
  AiProviderStatus,
  AssistantChatResponse,
  DependencyGraphResponse,
  DownstreamImpactResponse,
  Invitation,
  NotificationItem,
  Organization,
  OrganizationMember,
  Project,
  Task,
  TaskComment,
  User,
} from '@/types/api';

export const authApi = {
  register: (data: { email: string; password: string; fullName: string; jobTitle?: string }) =>
    apiClient.post<{ user: User; accessToken: string; refreshToken: string }>('/auth/register', data).then((r) => r.data),
  login: (data: { email: string; password: string }) =>
    apiClient.post<{ user: User; accessToken: string; refreshToken: string }>('/auth/login', data).then((r) => r.data),
  logout: (refreshToken?: string | null) =>
    apiClient.post('/auth/logout', { refreshToken }).then((r) => r.data),
  me: () => apiClient.get<User>('/auth/me').then((r) => r.data),
  updateProfile: (data: { fullName?: string; jobTitle?: string; avatarUrl?: string }) =>
    apiClient.patch<User>('/users/me', data).then((r) => r.data),
  sessions: () => apiClient.get<Array<{ id: string; userAgent?: string; ipAddress?: string; createdAt: string; expiresAt: string }>>('/auth/sessions').then((r) => r.data),
};

export const orgApi = {
  list: () => apiClient.get<Organization[]>('/organizations').then((r) => r.data),
  create: (data: { name: string; description?: string }) =>
    apiClient.post<Organization>('/organizations', data).then((r) => r.data),
  get: (orgId: string) => apiClient.get<Organization>(`/organizations/${orgId}`).then((r) => r.data),
  update: (orgId: string, data: { name?: string; description?: string }) =>
    apiClient.patch<Organization>(`/organizations/${orgId}`, data).then((r) => r.data),
  dashboard: (orgId: string) =>
    apiClient.get<{
      stats: {
        totalProjects: number;
        activeProjects: number;
        totalTasks: number;
        completedTasks: number;
        pendingTasks: number;
        overdueTasks: number;
        blockedTasks: number;
        completionPercentage: number;
      };
      statusBreakdown: Array<{ status: string; count: number }>;
      upcomingDeadlines: Array<Task & { project?: { id: string; name: string } }>;
      projects: Project[];
      recentActivity: ActivityItem[];
    }>(`/organizations/${orgId}/dashboard`).then((r) => r.data),
  search: (orgId: string, q: string) =>
    apiClient.get<{
      projects: Array<{ id: string; name: string; status: string; priority: string }>;
      tasks: Array<{ id: string; title: string; status: string; projectId: string; project: { name: string } }>;
      members: Array<{ id: string; fullName: string; email: string; role: string }>;
    }>(`/organizations/${orgId}/search`, { params: { q } }).then((r) => r.data),
};

export const membersApi = {
  list: (orgId: string) =>
    apiClient.get<OrganizationMember[]>(`/organizations/${orgId}/members`).then((r) => r.data),
  add: (orgId: string, data: { email: string; role: string }) =>
    apiClient.post<OrganizationMember>(`/organizations/${orgId}/members`, data).then((r) => r.data),
  updateRole: (orgId: string, memberId: string, role: string) =>
    apiClient.patch<OrganizationMember>(`/organizations/${orgId}/members/${memberId}`, { role }).then((r) => r.data),
  remove: (orgId: string, memberId: string) =>
    apiClient.delete(`/organizations/${orgId}/members/${memberId}`).then((r) => r.data),
  listInvitations: (orgId: string) =>
    apiClient.get<Invitation[]>(`/organizations/${orgId}/invitations`).then((r) => r.data),
  createInvitation: (orgId: string, data: { email?: string; role: string }) =>
    apiClient.post<Invitation>(`/organizations/${orgId}/invitations`, data).then((r) => r.data),
  revokeInvitation: (orgId: string, invitationId: string) =>
    apiClient.delete(`/organizations/${orgId}/invitations/${invitationId}`).then((r) => r.data),
  previewInvitation: (token: string) =>
    apiClient.get<Invitation & { organization: { id: string; name: string; slug: string } }>(`/invitations/${token}`).then((r) => r.data),
  acceptInvitation: (token: string) =>
    apiClient.post<{ organizationId: string; organizationName: string; role: string }>(`/invitations/${token}/accept`).then((r) => r.data),
};

export const projectsApi = {
  list: (orgId: string, params?: Record<string, unknown>) =>
    apiClient.get<{ items: Project[]; total: number }>(`/organizations/${orgId}/projects`, { params }).then((r) => r.data),
  create: (orgId: string, data: Record<string, unknown>) =>
    apiClient.post<Project>(`/organizations/${orgId}/projects`, data).then((r) => r.data),
  get: (orgId: string, projectId: string) =>
    apiClient.get<Project>(`/organizations/${orgId}/projects/${projectId}`).then((r) => r.data),
  dashboard: (orgId: string, projectId: string) =>
    apiClient.get<{
      project: Project;
      stats: {
        totalTasks: number;
        completedTasks: number;
        pendingTasks: number;
        overdueTasks: number;
        blockedTasks: number;
        completionPercentage: number;
      };
      statusBreakdown: Array<{ status: string; count: number }>;
      upcomingDeadlines: Task[];
      recentActivity: ActivityItem[];
    }>(`/organizations/${orgId}/projects/${projectId}/dashboard`).then((r) => r.data),
  update: (orgId: string, projectId: string, data: Record<string, unknown>) =>
    apiClient.patch<Project>(`/organizations/${orgId}/projects/${projectId}`, data).then((r) => r.data),
  archive: (orgId: string, projectId: string) =>
    apiClient.post(`/organizations/${orgId}/projects/${projectId}/archive`).then((r) => r.data),
  remove: (orgId: string, projectId: string) =>
    apiClient.delete(`/organizations/${orgId}/projects/${projectId}`).then((r) => r.data),
  addMember: (orgId: string, projectId: string, data: { userId: string; role?: string }) =>
    apiClient.post(`/organizations/${orgId}/projects/${projectId}/members`, data).then((r) => r.data),
  removeMember: (orgId: string, projectId: string, userId: string) =>
    apiClient.delete(`/organizations/${orgId}/projects/${projectId}/members/${userId}`).then((r) => r.data),
};

export const tasksApi = {
  list: (orgId: string, projectId: string, params?: Record<string, unknown>) =>
    apiClient.get<{ items: Task[]; total: number }>(`/organizations/${orgId}/projects/${projectId}/tasks`, { params }).then((r) => r.data),
  create: (orgId: string, projectId: string, data: Record<string, unknown>) =>
    apiClient.post<Task>(`/organizations/${orgId}/projects/${projectId}/tasks`, data).then((r) => r.data),
  get: (orgId: string, projectId: string, taskId: string) =>
    apiClient.get<Task>(`/organizations/${orgId}/projects/${projectId}/tasks/${taskId}`).then((r) => r.data),
  update: (orgId: string, projectId: string, taskId: string, data: Record<string, unknown>) =>
    apiClient.patch<Task>(`/organizations/${orgId}/projects/${projectId}/tasks/${taskId}`, data).then((r) => r.data),
  remove: (orgId: string, projectId: string, taskId: string) =>
    apiClient.delete(`/organizations/${orgId}/projects/${projectId}/tasks/${taskId}`).then((r) => r.data),
};

export const dependenciesApi = {
  getGraph: (orgId: string, projectId: string) =>
    apiClient.get<DependencyGraphResponse>(`/organizations/${orgId}/projects/${projectId}/dependencies`).then((r) => r.data),
  getImpact: (orgId: string, projectId: string, taskId: string) =>
    apiClient.get<DownstreamImpactResponse>(`/organizations/${orgId}/projects/${projectId}/dependencies/impact/${taskId}`).then((r) => r.data),
  create: (orgId: string, projectId: string, data: { predecessorId: string; successorId: string }) =>
    apiClient.post(`/organizations/${orgId}/projects/${projectId}/dependencies`, data).then((r) => r.data),
  remove: (orgId: string, projectId: string, dependencyId: string) =>
    apiClient.delete(`/organizations/${orgId}/projects/${projectId}/dependencies/${dependencyId}`).then((r) => r.data),
};

export const commentsApi = {
  list: (orgId: string, projectId: string, taskId: string) =>
    apiClient.get<TaskComment[]>(`/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/comments`).then((r) => r.data),
  create: (orgId: string, projectId: string, taskId: string, data: { content: string; mentionedUserIds?: string[] }) =>
    apiClient.post<TaskComment>(`/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/comments`, data).then((r) => r.data),
  remove: (orgId: string, projectId: string, taskId: string, commentId: string) =>
    apiClient.delete(`/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/comments/${commentId}`).then((r) => r.data),
};

export const notificationsApi = {
  list: (params?: { organizationId?: string; unreadOnly?: boolean }) =>
    apiClient.get<{ items: NotificationItem[]; unreadCount: number; total: number }>('/notifications', { params }).then((r) => r.data),
  unreadCount: (organizationId?: string) =>
    apiClient.get<{ unreadCount: number }>('/notifications/unread-count', { params: { organizationId } }).then((r) => r.data),
  markRead: (id: string) => apiClient.patch(`/notifications/${id}/read`).then((r) => r.data),
  markAllRead: (organizationId?: string) =>
    apiClient.post('/notifications/read-all', null, { params: { organizationId } }).then((r) => r.data),
  syncDeadlines: (organizationId: string) =>
    apiClient.post('/notifications/sync-deadlines', null, { params: { organizationId } }).then((r) => r.data),
};

export const activityApi = {
  listOrg: (orgId: string, params?: { page?: number; pageSize?: number }) =>
    apiClient.get<{ items: ActivityItem[]; total: number }>(`/organizations/${orgId}/activity`, { params }).then((r) => r.data),
  listProject: (orgId: string, projectId: string, params?: { page?: number; pageSize?: number }) =>
    apiClient.get<{ items: ActivityItem[]; total: number }>(`/organizations/${orgId}/projects/${projectId}/activity`, { params }).then((r) => r.data),
};

export const aiApi = {
  status: (orgId: string) =>
    apiClient.get<AiProviderStatus>(`/organizations/${orgId}/ai/status`).then((r) => r.data),
  generatePlan: (orgId: string, data: { description: string; projectName?: string }) =>
    apiClient.post<AiProjectPlan>(`/organizations/${orgId}/ai/planner/generate`, data).then((r) => r.data),
  approvePlan: (orgId: string, data: { projectId?: string; createNewProject?: boolean; startDate?: string; plan: AiProjectPlan }) =>
    apiClient.post<{ project: Project; createdTaskCount: number; createdSubtaskCount: number; createdDependencyCount: number }>(
      `/organizations/${orgId}/ai/planner/approve`,
      data,
    ).then((r) => r.data),
  chat: (orgId: string, data: { projectId: string; question: string }) =>
    apiClient.post<AssistantChatResponse>(`/organizations/${orgId}/ai/assistant/chat`, data).then((r) => r.data),
};
