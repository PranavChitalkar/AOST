export enum OrganizationRole {
  OWNER = 'OWNER',
  ADMIN = 'ADMIN',
  PROJECT_MANAGER = 'PROJECT_MANAGER',
  MEMBER = 'MEMBER',
}

export enum ProjectStatus {
  PLANNED = 'PLANNED',
  ACTIVE = 'ACTIVE',
  ON_HOLD = 'ON_HOLD',
  COMPLETED = 'COMPLETED',
  ARCHIVED = 'ARCHIVED',
}

export enum Priority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum TaskStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  IN_REVIEW = 'IN_REVIEW',
  BLOCKED = 'BLOCKED',
  COMPLETED = 'COMPLETED',
}

export enum NotificationType {
  TASK_ASSIGNED = 'TASK_ASSIGNED',
  TASK_UPDATED = 'TASK_UPDATED',
  TASK_DEADLINE_APPROACHING = 'TASK_DEADLINE_APPROACHING',
  TASK_OVERDUE = 'TASK_OVERDUE',
  NEW_COMMENT = 'NEW_COMMENT',
  USER_MENTIONED = 'USER_MENTIONED',
}

export enum InvitationStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  REVOKED = 'REVOKED',
  EXPIRED = 'EXPIRED',
}

export enum IntegrationType {
  GITHUB = 'GITHUB',
  GOOGLE_CALENDAR = 'GOOGLE_CALENDAR',
  EMAIL = 'EMAIL',
}

export enum ApprovalStatus {
  PENDING = 'PENDING',
  IN_REVIEW = 'IN_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CHANGES_REQUESTED = 'CHANGES_REQUESTED',
}

export enum ApprovalEntityType {
  PROJECT = 'PROJECT',
  TASK = 'TASK',
  AI_PLAN = 'AI_PLAN',
  BUDGET_CHANGE = 'BUDGET_CHANGE',
}

export enum AuditSeverity {
  INFO = 'INFO',
  WARNING = 'WARNING',
  CRITICAL = 'CRITICAL',
}

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  jobTitle: string | null;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  role: OrganizationRole;
  createdAt: string;
}

export interface ProjectDashboardStats {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  blockedTasks: number;
  completionPercentage: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AiSubtaskDraft {
  title: string;
  description?: string;
  estimatedHours: number;
}

export interface AiTaskDraft {
  tempId: string;
  title: string;
  description: string;
  milestoneTitle?: string;
  priority: Priority;
  estimatedHours: number;
  startDayOffset: number;
  dueDayOffset: number;
  subtasks: AiSubtaskDraft[];
  dependsOnTempIds: string[];
}

export interface AiMilestoneDraft {
  title: string;
  description: string;
  dueDayOffset: number;
}

export interface AiProjectPlan {
  projectTitle: string;
  summary: string;
  requirements: string[];
  milestones: AiMilestoneDraft[];
  tasks: AiTaskDraft[];
}
