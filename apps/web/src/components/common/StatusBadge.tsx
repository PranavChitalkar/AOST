import { Badge } from '@/components/ui/badge';

const TASK_STATUS_MAP: Record<string, { label: string; variant: 'default' | 'blue' | 'amber' | 'red' | 'emerald' }> = {
  TODO: { label: 'To Do', variant: 'default' },
  IN_PROGRESS: { label: 'In Progress', variant: 'blue' },
  IN_REVIEW: { label: 'In Review', variant: 'amber' },
  BLOCKED: { label: 'Blocked', variant: 'red' },
  COMPLETED: { label: 'Completed', variant: 'emerald' },
};

const PROJECT_STATUS_MAP: Record<string, { label: string; variant: 'default' | 'blue' | 'amber' | 'emerald' }> = {
  PLANNED: { label: 'Planned', variant: 'default' },
  ACTIVE: { label: 'Active', variant: 'blue' },
  ON_HOLD: { label: 'On Hold', variant: 'amber' },
  COMPLETED: { label: 'Completed', variant: 'emerald' },
  ARCHIVED: { label: 'Archived', variant: 'default' },
};

const PRIORITY_MAP: Record<string, { label: string; variant: 'default' | 'blue' | 'amber' | 'red' }> = {
  LOW: { label: 'Low', variant: 'default' },
  MEDIUM: { label: 'Medium', variant: 'blue' },
  HIGH: { label: 'High', variant: 'amber' },
  URGENT: { label: 'Urgent', variant: 'red' },
};

export function TaskStatusBadge({ status }: { status: string }) {
  const cfg = TASK_STATUS_MAP[status] ?? { label: status, variant: 'default' as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function ProjectStatusBadge({ status }: { status: string }) {
  const cfg = PROJECT_STATUS_MAP[status] ?? { label: status, variant: 'default' as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  const cfg = PRIORITY_MAP[priority] ?? { label: priority, variant: 'default' as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function RoleBadge({ role }: { role: string }) {
  const label = role.replace(/_/g, ' ');
  return <Badge variant={role === 'OWNER' ? 'slate' : 'default'}>{label}</Badge>;
}
