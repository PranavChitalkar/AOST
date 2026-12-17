import type {
  AiProjectPlan,
  OrganizationRole,
  Priority,
  ProjectStatus,
  TaskStatus,
} from '@ai-os/shared-types';

export interface User {
  id: string;
  email: string;
  fullName: string;
  jobTitle?: string | null;
  avatarUrl?: string | null;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  role: OrganizationRole;
  memberCount?: number;
  projectCount?: number;
  createdAt: string;
}

export interface OrganizationMember {
  id: string;
  userId: string;
  organizationId: string;
  role: OrganizationRole;
  joinedAt: string;
  user: User;
}

export interface Invitation {
  id: string;
  organizationId: string;
  email: string;
  role: OrganizationRole;
  token: string;
  status: string;
  expiresAt: string;
  createdAt: string;
  invitedBy?: { id: string; fullName: string; email: string };
}

export interface ProjectStats {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  blockedTasks?: number;
  completionPercentage: number;
}

export interface Project {
  id: string;
  organizationId: string;
  ownerId: string;
  name: string;
  description?: string | null;
  status: ProjectStatus;
  priority: Priority;
  startDate?: string | null;
  dueDate?: string | null;
  createdAt: string;
  updatedAt: string;
  owner: { id: string; fullName: string; email: string; avatarUrl?: string | null };
  members?: Array<{
    id: string;
    userId: string;
    role: string;
    user: User;
  }>;
  _count?: { members: number };
  stats?: ProjectStats;
}

export interface Task {
  id: string;
  organizationId: string;
  projectId: string;
  parentTaskId?: string | null;
  assigneeId?: string | null;
  createdById: string;
  title: string;
  description?: string | null;
  milestoneTitle?: string | null;
  priority: Priority;
  status: TaskStatus;
  startDate?: string | null;
  dueDate?: string | null;
  estimatedEffortHours?: number | null;
  position: number;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  assignee?: User | null;
  createdBy?: { id: string; fullName: string; email: string };
  project?: { id: string; name: string; status: ProjectStatus };
  parentTask?: { id: string; title: string; status: TaskStatus } | null;
  subtasks?: Task[];
  predecessors?: Array<{
    id: string;
    predecessorId: string;
    successorId: string;
    predecessor: { id: string; title: string; status: TaskStatus; priority?: Priority; dueDate?: string | null };
  }>;
  successors?: Array<{
    id: string;
    predecessorId: string;
    successorId: string;
    successor: { id: string; title: string; status: TaskStatus; priority?: Priority; dueDate?: string | null };
  }>;
  comments?: TaskComment[];
  _count?: {
    subtasks: number;
    comments: number;
    predecessors: number;
    successors: number;
  };
}

export interface TaskComment {
  id: string;
  taskId: string;
  projectId: string;
  authorId: string;
  content: string;
  mentionedIds: string[];
  createdAt: string;
  updatedAt: string;
  author: User;
}

export interface DependencyGraphResponse {
  nodes: Array<{
    id: string;
    title: string;
    status: TaskStatus;
    priority: Priority;
    dueDate?: string | null;
    milestoneTitle?: string | null;
    assignee?: { id: string; fullName: string } | null;
    isBlocked: boolean;
    hasIncompletePredecessor: boolean;
    predecessorCount: number;
    successorCount: number;
  }>;
  edges: Array<{
    id: string;
    predecessorId: string;
    successorId: string;
    predecessor: { id: string; title: string; status: TaskStatus };
    successor: { id: string; title: string; status: TaskStatus };
  }>;
  blockedTaskIds: string[];
}

export interface DownstreamImpactResponse {
  sourceTaskId: string;
  affectedCount: number;
  affectedTasks: Array<{
    id: string;
    title: string;
    status: TaskStatus;
    priority: Priority;
    dueDate?: string | null;
    assignee?: { id: string; fullName: string } | null;
    depth: number;
  }>;
}

export interface NotificationItem {
  id: string;
  organizationId: string;
  projectId?: string | null;
  userId: string;
  type: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  organizationId: string;
  projectId?: string | null;
  taskId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
  actor: { id: string; fullName: string; email: string; avatarUrl?: string | null };
  project?: { id: string; name: string } | null;
  task?: { id: string; title: string } | null;
}

export interface AiProviderStatus {
  configured: boolean;
  baseUrl: string;
  model: string;
  message: string;
}

export interface AssistantChatResponse {
  answer: string;
  mode: 'deterministic' | 'llm';
  projectId: string;
  stats: ProjectStats;
  referencedTasks?: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    dueDate: string | null;
    assigneeName: string | null;
  }>;
}

export type { AiProjectPlan };
