import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Trash2 } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cn, extractErrorMessage, formatDate, isTaskOverdue } from '@/lib/utils';
import { membersApi, tasksApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';
import { CreateTaskDialog } from './CreateTaskDialog';

export function TaskTablePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState('position');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [createOpen, setCreateOpen] = useState(false);

  const membersQuery = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => membersApi.list(orgId!),
    enabled: !!orgId,
  });

  const tasksQuery = useQuery({
    queryKey: [
      'tasks',
      orgId,
      projectId,
      search,
      statusFilter,
      priorityFilter,
      assigneeFilter,
      overdueOnly,
      sortBy,
      sortOrder,
    ],
    queryFn: () =>
      tasksApi.list(orgId!, projectId!, {
        search: search || undefined,
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        assigneeId: assigneeFilter || undefined,
        overdue: overdueOnly || undefined,
        sortBy,
        sortOrder,
        pageSize: 100,
      }),
    enabled: !!orgId && !!projectId,
  });

  const updateMutation = useMutation({
    mutationFn: ({ taskId, data }: { taskId: string; data: Record<string, unknown> }) =>
      tasksApi.update(orgId!, projectId!, taskId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-dashboard', orgId, projectId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (taskId: string) => tasksApi.remove(orgId!, projectId!, taskId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-dashboard', orgId, projectId] });
    },
  });

  if (!orgId || !projectId || tasksQuery.isLoading) {
    return <LoadingState label="Loading task table..." />;
  }
  if (tasksQuery.isError || !tasksQuery.data) {
    return <ErrorState message={extractErrorMessage(tasksQuery.error)} />;
  }

  const tasks = tasksQuery.data.items;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Task Table</h1>
          <p className="text-sm text-slate-500">
            Search, filter, sort, and update project tasks inline.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Task
        </Button>
      </div>

      {/* Filters & Sorting */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search tasks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="TODO">To Do</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="IN_REVIEW">In Review</option>
          <option value="BLOCKED">Blocked</option>
          <option value="COMPLETED">Completed</option>
        </Select>
        <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
          <option value="">All Priorities</option>
          <option value="LOW">Low</option>
          <option value="MEDIUM">Medium</option>
          <option value="HIGH">High</option>
          <option value="URGENT">Urgent</option>
        </Select>
        <Select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
          <option value="">All Assignees</option>
          {(membersQuery.data ?? []).map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.user.fullName}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <Select
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, order] = e.target.value.split(':');
              setSortBy(field);
              setSortOrder(order as 'asc' | 'desc');
            }}
          >
            <option value="position:asc">Order (Default)</option>
            <option value="dueDate:asc">Due Date (Earliest)</option>
            <option value="dueDate:desc">Due Date (Latest)</option>
            <option value="priority:desc">Priority</option>
            <option value="updatedAt:desc">Recently Updated</option>
            <option value="title:asc">Title (A-Z)</option>
          </Select>
        </div>
      </div>

      <label className="inline-flex items-center gap-2 text-xs text-slate-600">
        <input
          type="checkbox"
          checked={overdueOnly}
          onChange={(e) => setOverdueOnly(e.target.checked)}
          className="rounded border-slate-300"
        />
        Show overdue tasks only
      </label>

      {tasks.length === 0 ? (
        <EmptyState
          title="No matching tasks"
          description="Adjust your filters or create a new task."
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              Create Task
            </Button>
          }
        />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Effort</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.map((task) => {
                  const overdue = isTaskOverdue(task.status, task.dueDate);
                  return (
                    <tr key={task.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <Link
                          to={`/projects/${projectId}/tasks/${task.id}`}
                          className="font-medium text-slate-900 hover:text-blue-600"
                        >
                          {task.title}
                        </Link>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {task._count?.subtasks ?? 0} subtasks · {task._count?.comments ?? 0} comments
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          value={task.status}
                          onChange={(e) =>
                            updateMutation.mutate({
                              taskId: task.id,
                              data: { status: e.target.value },
                            })
                          }
                          className="h-8 w-36 text-xs"
                        >
                          <option value="TODO">To Do</option>
                          <option value="IN_PROGRESS">In Progress</option>
                          <option value="IN_REVIEW">In Review</option>
                          <option value="BLOCKED">Blocked</option>
                          <option value="COMPLETED">Completed</option>
                        </Select>
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          value={task.priority}
                          onChange={(e) =>
                            updateMutation.mutate({
                              taskId: task.id,
                              data: { priority: e.target.value },
                            })
                          }
                          className="h-8 w-28 text-xs"
                        >
                          <option value="LOW">Low</option>
                          <option value="MEDIUM">Medium</option>
                          <option value="HIGH">High</option>
                          <option value="URGENT">Urgent</option>
                        </Select>
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          value={task.assigneeId ?? ''}
                          onChange={(e) =>
                            updateMutation.mutate({
                              taskId: task.id,
                              data: { assigneeId: e.target.value || null },
                            })
                          }
                          className="h-8 w-40 text-xs"
                        >
                          <option value="">Unassigned</option>
                          {(membersQuery.data ?? []).map((m) => (
                            <option key={m.userId} value={m.userId}>
                              {m.user.fullName}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className={cn('px-4 py-3 text-xs', overdue ? 'font-semibold text-red-600' : 'text-slate-600')}>
                        {formatDate(task.dueDate)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {task.estimatedEffortHours ? `${task.estimatedEffortHours}h` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Delete task"
                          onClick={() => {
                            if (window.confirm(`Delete task "${task.title}"?`)) {
                              deleteMutation.mutate(task.id);
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <CreateTaskDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        orgId={orgId}
        projectId={projectId}
      />
    </div>
  );
}
