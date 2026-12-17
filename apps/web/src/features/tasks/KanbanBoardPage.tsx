import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, MessageSquare, Plus } from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/common/States';
import { PriorityBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { useProjectSocket } from '@/hooks/useSocket';
import { cn, extractErrorMessage, formatDate, isTaskOverdue } from '@/lib/utils';
import { tasksApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';
import { CreateTaskDialog } from './CreateTaskDialog';

const COLUMNS = [
  { key: 'TODO', label: 'To Do', accent: 'border-t-slate-400' },
  { key: 'IN_PROGRESS', label: 'In Progress', accent: 'border-t-blue-600' },
  { key: 'IN_REVIEW', label: 'In Review', accent: 'border-t-amber-500' },
  { key: 'BLOCKED', label: 'Blocked', accent: 'border-t-red-600' },
  { key: 'COMPLETED', label: 'Completed', accent: 'border-t-emerald-600' },
] as const;

export function KanbanBoardPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const queryClient = useQueryClient();
  const { onlineUsers } = useProjectSocket(projectId);

  const [createOpen, setCreateOpen] = useState(false);
  const [defaultStatus, setDefaultStatus] = useState('TODO');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);

  const tasksQuery = useQuery({
    queryKey: ['tasks', orgId, projectId, 'board'],
    queryFn: () => tasksApi.list(orgId!, projectId!, { pageSize: 100 }),
    enabled: !!orgId && !!projectId,
  });

  const statusMutation = useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: string }) =>
      tasksApi.update(orgId!, projectId!, taskId, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-dashboard', orgId, projectId] });
    },
  });

  if (!orgId || !projectId || tasksQuery.isLoading) {
    return <LoadingState label="Loading Kanban board..." />;
  }
  if (tasksQuery.isError || !tasksQuery.data) {
    return <ErrorState message={extractErrorMessage(tasksQuery.error)} />;
  }

  const tasks = tasksQuery.data.items;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Kanban Board</h1>
          <p className="text-sm text-slate-500">
            Drag cards or update status to collaborate in real time.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {onlineUsers.length > 0 && (
            <div className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              {onlineUsers.map((u) => u.fullName.split(' ')[0]).join(', ')} online
            </div>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setDefaultStatus('TODO');
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            New Task
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {COLUMNS.map((col) => {
          const columnTasks = tasks.filter((t) => t.status === col.key);
          return (
            <div
              key={col.key}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedTaskId) {
                  statusMutation.mutate({ taskId: draggedTaskId, status: col.key });
                  setDraggedTaskId(null);
                }
              }}
              className={cn(
                'flex min-h-[420px] flex-col rounded-lg border border-slate-200 border-t-4 bg-slate-100/70 p-3',
                col.accent,
              )}
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    {col.label}
                  </h2>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    {columnTasks.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDefaultStatus(col.key);
                    setCreateOpen(true);
                  }}
                  className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-800"
                  title={`Add task to ${col.label}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex-1 space-y-2.5">
                {columnTasks.map((task) => {
                  const overdue = isTaskOverdue(task.status, task.dueDate);
                  return (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={() => setDraggedTaskId(task.id)}
                      className="cursor-grab rounded-md border border-slate-200 bg-white p-3 shadow-sm active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/projects/${projectId}/tasks/${task.id}`}
                          className="text-sm font-medium text-slate-900 hover:text-blue-600"
                        >
                          {task.title}
                        </Link>
                      </div>

                      {task.milestoneTitle && (
                        <div className="mt-1 text-[11px] font-medium text-slate-400">
                          {task.milestoneTitle}
                        </div>
                      )}

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <PriorityBadge priority={task.priority} />
                        {task.dueDate && (
                          <span
                            className={cn(
                              'flex items-center gap-1 text-[11px]',
                              overdue ? 'font-semibold text-red-600' : 'text-slate-500',
                            )}
                          >
                            <Calendar className="h-3 w-3" />
                            {formatDate(task.dueDate)}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2">
                        <span className="truncate text-[11px] text-slate-500">
                          {task.assignee?.fullName ?? 'Unassigned'}
                        </span>
                        <span className="flex items-center gap-1 text-[11px] text-slate-400">
                          <MessageSquare className="h-3 w-3" />
                          {task._count?.comments ?? 0}
                        </span>
                      </div>

                      <div className="mt-2">
                        <Select
                          aria-label={`Change status for ${task.title}`}
                          value={task.status}
                          onChange={(e) =>
                            statusMutation.mutate({ taskId: task.id, status: e.target.value })
                          }
                          className="h-7 text-[11px]"
                        >
                          {COLUMNS.map((c) => (
                            <option key={c.key} value={c.key}>
                              {c.label}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <CreateTaskDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        orgId={orgId}
        projectId={projectId}
        defaultStatus={defaultStatus}
      />
    </div>
  );
}
