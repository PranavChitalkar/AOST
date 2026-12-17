import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, GitBranch, MessageSquare, Plus, Trash2 } from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/common/States';
import { PriorityBadge, TaskStatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { extractErrorMessage, formatDateTime, toInputDate } from '@/lib/utils';
import { commentsApi, dependenciesApi, membersApi, tasksApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function TaskDetailsPage() {
  const { projectId, taskId } = useParams<{ projectId: string; taskId: string }>();
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('TODO');
  const [priority, setPriority] = useState('MEDIUM');
  const [assigneeId, setAssigneeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [effort, setEffort] = useState('');
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [saveFeedback, setSaveFeedback] = useState('');
  const [saveError, setSaveError] = useState('');

  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [commentText, setCommentText] = useState('');

  const taskQuery = useQuery({
    queryKey: ['task', taskId],
    queryFn: () => tasksApi.get(orgId!, projectId!, taskId!),
    enabled: !!orgId && !!projectId && !!taskId,
  });

  const membersQuery = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => membersApi.list(orgId!),
    enabled: !!orgId,
  });

  const impactQuery = useQuery({
    queryKey: ['dependency-impact', taskId],
    queryFn: () => dependenciesApi.getImpact(orgId!, projectId!, taskId!),
    enabled: !!orgId && !!projectId && !!taskId,
  });

  useEffect(() => {
    const t = taskQuery.data;
    if (t) {
      setTitle(t.title);
      setDescription(t.description ?? '');
      setStatus(t.status);
      setPriority(t.priority);
      setAssigneeId(t.assigneeId ?? '');
      setStartDate(toInputDate(t.startDate));
      setDueDate(toInputDate(t.dueDate));
      setEffort(t.estimatedEffortHours ? String(t.estimatedEffortHours) : '');
      setMilestoneTitle(t.milestoneTitle ?? '');
    }
  }, [taskQuery.data]);

  const updateMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      tasksApi.update(orgId!, projectId!, taskId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      queryClient.invalidateQueries({ queryKey: ['tasks', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-dashboard', orgId, projectId] });
      setSaveFeedback('Task updated.');
      setSaveError('');
    },
    onError: (err) => {
      setSaveFeedback('');
      setSaveError(extractErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => tasksApi.remove(orgId!, projectId!, taskId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks', orgId, projectId] });
      navigate(`/projects/${projectId}/tasks`);
    },
  });

  const createSubtaskMutation = useMutation({
    mutationFn: (stTitle: string) =>
      tasksApi.create(orgId!, projectId!, {
        title: stTitle,
        parentTaskId: taskId,
        priority: 'MEDIUM',
        status: 'TODO',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      setSubtaskTitle('');
    },
  });

  const toggleSubtaskMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: string }) =>
      tasksApi.update(orgId!, projectId!, id, { status: nextStatus }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['task', taskId] }),
  });

  const createCommentMutation = useMutation({
    mutationFn: (content: string) => commentsApi.create(orgId!, projectId!, taskId!, { content }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      setCommentText('');
    },
  });

  if (!orgId || !projectId || !taskId || taskQuery.isLoading) {
    return <LoadingState label="Loading task details..." />;
  }
  if (taskQuery.isError || !taskQuery.data) {
    return <ErrorState message={extractErrorMessage(taskQuery.error)} />;
  }

  const task = taskQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to={`/projects/${projectId}/tasks`}>
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Back to Tasks
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <TaskStatusBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Project: {task.project?.name} · Created {formatDateTime(task.createdAt)} · Updated{' '}
              {formatDateTime(task.updatedAt)}
            </p>
          </div>
        </div>

        <Button
          variant="destructive"
          size="sm"
          onClick={() => {
            if (window.confirm(`Delete task "${task.title}"?`)) {
              deleteMutation.mutate();
            }
          }}
        >
          <Trash2 className="h-4 w-4" />
          Delete Task
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 cols: Edit Form, Subtasks, Comments */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Task Details</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSaveFeedback('');
                  updateMutation.mutate({
                    title,
                    description,
                    status,
                    priority,
                    assigneeId: assigneeId || null,
                    startDate: startDate ? new Date(startDate).toISOString() : null,
                    dueDate: dueDate ? new Date(dueDate).toISOString() : null,
                    estimatedEffortHours: effort ? Number(effort) : null,
                    milestoneTitle: milestoneTitle || null,
                  });
                }}
              >
                {saveFeedback && (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                    {saveFeedback}
                  </div>
                )}
                {saveError && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {saveError}
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Description
                  </label>
                  <Textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
                    <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                      <option value="TODO">To Do</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="IN_REVIEW">In Review</option>
                      <option value="BLOCKED">Blocked</option>
                      <option value="COMPLETED">Completed</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Priority
                    </label>
                    <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Assignee
                    </label>
                    <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                      <option value="">Unassigned</option>
                      {(membersQuery.data ?? []).map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.user.fullName}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Start Date
                    </label>
                    <Input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Due Date
                    </label>
                    <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Effort (hrs)
                    </label>
                    <Input
                      type="number"
                      step="0.5"
                      min="0"
                      value={effort}
                      onChange={(e) => setEffort(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Milestone
                    </label>
                    <Input
                      value={milestoneTitle}
                      onChange={(e) => setMilestoneTitle(e.target.value)}
                    />
                  </div>
                </div>

                <Button type="submit" variant="primary" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Subtasks */}
          <Card>
            <CardHeader>
              <CardTitle>Subtasks ({task.subtasks?.length ?? 0})</CardTitle>
              <CardDescription>Break down execution into smaller deliverables</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!subtaskTitle.trim()) return;
                  createSubtaskMutation.mutate(subtaskTitle.trim());
                }}
              >
                <Input
                  placeholder="Add a subtask..."
                  value={subtaskTitle}
                  onChange={(e) => setSubtaskTitle(e.target.value)}
                />
                <Button type="submit" variant="outline" disabled={createSubtaskMutation.isPending}>
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
              </form>

              <div className="divide-y divide-slate-100">
                {(task.subtasks ?? []).map((st) => (
                  <div key={st.id} className="flex items-center justify-between py-2">
                    <label className="flex items-center gap-2.5 text-sm text-slate-800">
                      <input
                        type="checkbox"
                        checked={st.status === 'COMPLETED'}
                        onChange={(e) =>
                          toggleSubtaskMutation.mutate({
                            id: st.id,
                            nextStatus: e.target.checked ? 'COMPLETED' : 'TODO',
                          })
                        }
                        className="rounded border-slate-300"
                      />
                      <span className={st.status === 'COMPLETED' ? 'line-through text-slate-400' : ''}>
                        {st.title}
                      </span>
                    </label>
                    <TaskStatusBadge status={st.status} />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Comments */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-slate-600" />
                Comments ({task.comments?.length ?? 0})
              </CardTitle>
              <CardDescription>
                Mention teammates using @Name (e.g. @Priya) to notify them in real time.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                {(task.comments ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">No comments yet.</p>
                ) : (
                  (task.comments ?? []).map((c) => (
                    <div key={c.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900">
                          {c.author.fullName}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatDateTime(c.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{c.content}</p>
                    </div>
                  ))
                )}
              </div>

              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!commentText.trim()) return;
                  createCommentMutation.mutate(commentText.trim());
                }}
              >
                <Textarea
                  placeholder="Write a comment... Use @Name to mention a teammate"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                />
                <div className="flex items-center justify-between">
                  <div className="flex flex-wrap gap-1">
                    {(membersQuery.data ?? []).slice(0, 4).map((m) => (
                      <button
                        key={m.userId}
                        type="button"
                        onClick={() =>
                          setCommentText((prev) =>
                            `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${m.user.fullName} `,
                          )
                        }
                        className="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100"
                      >
                        @{m.user.fullName.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                  <Button type="submit" variant="primary" size="sm" disabled={createCommentMutation.isPending}>
                    Post Comment
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Right col: Dependencies & Downstream Impact */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-slate-600" />
                Dependencies
              </CardTitle>
              <CardDescription>Predecessors, successors, and delay impact</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase text-slate-500">
                  Blocked By (Predecessors)
                </div>
                {(task.predecessors ?? []).length === 0 ? (
                  <p className="text-xs text-slate-400">None</p>
                ) : (
                  <div className="space-y-1.5">
                    {(task.predecessors ?? []).map((dep) => (
                      <Link
                        key={dep.id}
                        to={`/projects/${projectId}/tasks/${dep.predecessor.id}`}
                        className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50"
                      >
                        <span className="truncate font-medium text-slate-800">
                          {dep.predecessor.title}
                        </span>
                        <TaskStatusBadge status={dep.predecessor.status} />
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase text-slate-500">
                  Unlocks (Successors)
                </div>
                {(task.successors ?? []).length === 0 ? (
                  <p className="text-xs text-slate-400">None</p>
                ) : (
                  <div className="space-y-1.5">
                    {(task.successors ?? []).map((dep) => (
                      <Link
                        key={dep.id}
                        to={`/projects/${projectId}/tasks/${dep.successor.id}`}
                        className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50"
                      >
                        <span className="truncate font-medium text-slate-800">
                          {dep.successor.title}
                        </span>
                        <TaskStatusBadge status={dep.successor.status} />
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {impactQuery.data && (
                <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3">
                  <div className="text-xs font-semibold text-amber-900">
                    Downstream Delay Impact ({impactQuery.data.affectedCount})
                  </div>
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    If this task is delayed, these downstream tasks are potentially affected:
                  </p>
                  {impactQuery.data.affectedTasks.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-amber-700">No downstream tasks affected.</p>
                  ) : (
                    <ul className="mt-2 space-y-1">
                      {impactQuery.data.affectedTasks.map((t) => (
                        <li key={t.id} className="text-xs text-amber-900">
                          · {t.title} <span className="text-[10px] text-amber-700">(hop {t.depth})</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <Link to={`/projects/${projectId}/dependencies`} className="block">
                <Button variant="outline" size="sm" className="w-full">
                  Open Dependency Graph
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
