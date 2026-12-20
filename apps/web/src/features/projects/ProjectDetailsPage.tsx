import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Bot,
  Calendar,
  Edit3,
  GitBranch,
  Kanban,
  TableProperties,
  UserPlus,
  X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ErrorState, LoadingState } from '@/components/common/States';
import { PriorityBadge, ProjectStatusBadge, TaskStatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  extractErrorMessage,
  formatDate,
  formatDateTime,
  isTaskOverdue,
  toInputDate,
} from '@/lib/utils';
import { integrationsApi, membersApi, orgApi, projectsApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function ProjectDetailsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const queryClient = useQueryClient();

  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('PLANNED');
  const [priority, setPriority] = useState('MEDIUM');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [editError, setEditError] = useState('');

  const orgListQuery = useQuery({ queryKey: ['organizations'], queryFn: orgApi.list });
  const currentOrg = orgListQuery.data?.find((o) => o.id === orgId);
  const canManage =
    currentOrg?.role === 'OWNER' ||
    currentOrg?.role === 'ADMIN' ||
    currentOrg?.role === 'PROJECT_MANAGER';

  const dashboardQuery = useQuery({
    queryKey: ['project-dashboard', orgId, projectId],
    queryFn: () => projectsApi.dashboard(orgId!, projectId!),
    enabled: !!orgId && !!projectId,
  });

  const orgMembersQuery = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => membersApi.list(orgId!),
    enabled: !!orgId,
  });

  useEffect(() => {
    const p = dashboardQuery.data?.project;
    if (p) {
      setName(p.name);
      setDescription(p.description ?? '');
      setStatus(p.status);
      setPriority(p.priority);
      setStartDate(toInputDate(p.startDate));
      setDueDate(toInputDate(p.dueDate));
    }
  }, [dashboardQuery.data?.project]);

  const updateMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      projectsApi.update(orgId!, projectId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-dashboard', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['projects', orgId] });
      setEditOpen(false);
      setEditError('');
    },
    onError: (err) => setEditError(extractErrorMessage(err)),
  });

  const addMemberMutation = useMutation({
    mutationFn: (userId: string) => projectsApi.addMember(orgId!, projectId!, { userId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-dashboard', orgId, projectId] });
      setSelectedUserId('');
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) => projectsApi.removeMember(orgId!, projectId!, userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-dashboard', orgId, projectId] });
    },
  });

  if (!orgId || !projectId || dashboardQuery.isLoading) {
    return <LoadingState label="Loading project dashboard..." />;
  }
  if (dashboardQuery.isError || !dashboardQuery.data) {
    return <ErrorState message={extractErrorMessage(dashboardQuery.error)} />;
  }

  const { project, stats, statusBreakdown, upcomingDeadlines, recentActivity } =
    dashboardQuery.data;

  const currentMemberIds = new Set((project.members ?? []).map((m) => m.userId));
  const availableOrgMembers = (orgMembersQuery.data ?? []).filter(
    (m) => !currentMemberIds.has(m.userId),
  );

  const chartData = statusBreakdown.map((item) => ({
    name: item.status.replace(/_/g, ' '),
    count: item.count,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold text-slate-900">{project.name}</h1>
            <ProjectStatusBadge status={project.status} />
            <PriorityBadge priority={project.priority} />
          </div>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            {project.description || 'No project description set.'}
          </p>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
            <span>Owner: {project.owner.fullName}</span>
            <span>Start: {formatDate(project.startDate)}</span>
            <span>Due: {formatDate(project.dueDate)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/projects/${project.id}/board`}>
            <Button variant="outline" size="sm">
              <Kanban className="h-4 w-4" />
              Kanban
            </Button>
          </Link>
          <Link to={`/projects/${project.id}/tasks`}>
            <Button variant="outline" size="sm">
              <TableProperties className="h-4 w-4" />
              Tasks
            </Button>
          </Link>
          <Link to={`/projects/${project.id}/dependencies`}>
            <Button variant="outline" size="sm">
              <GitBranch className="h-4 w-4" />
              Dependencies
            </Button>
          </Link>
          <Link to="/ai/assistant">
            <Button variant="outline" size="sm">
              <Bot className="h-4 w-4 text-blue-600" />
              Ask AI
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const ics = await integrationsApi.downloadProjectIcs(orgId!, project.id);
              const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            <Calendar className="h-4 w-4" />
            Export .ICS
          </Button>
          {canManage && (
            <Button variant="primary" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 className="h-4 w-4" />
              Edit Project
            </Button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Total Tasks</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{stats.totalTasks}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Completed Tasks</div>
            <div className="mt-1 text-2xl font-bold text-emerald-700">{stats.completedTasks}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Pending Tasks</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{stats.pendingTasks}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Overdue Tasks</div>
            <div className="mt-1 text-2xl font-bold text-red-600">{stats.overdueTasks}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex justify-between text-xs text-slate-500">
              <span>Completion</span>
              <span className="font-semibold text-blue-600">{stats.completionPercentage}%</span>
            </div>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-blue-600"
                style={{ width: `${stats.completionPercentage}%` }}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Status Chart */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Task Progress Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Project Members */}
        <Card>
          <CardHeader>
            <CardTitle>Project Team ({project.members?.length ?? 0})</CardTitle>
            <CardDescription>Members collaborating on this project</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {canManage && availableOrgMembers.length > 0 && (
              <div className="flex gap-2">
                <Select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="h-8 text-xs"
                >
                  <option value="">Add org member...</option>
                  {availableOrgMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.user.fullName}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!selectedUserId || addMemberMutation.isPending}
                  onClick={() => selectedUserId && addMemberMutation.mutate(selectedUserId)}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {(project.members ?? []).map((pm) => (
                <div key={pm.id} className="flex items-center justify-between py-2">
                  <div>
                    <div className="text-xs font-medium text-slate-900">{pm.user.fullName}</div>
                    <div className="text-[11px] text-slate-500">{pm.role}</div>
                  </div>
                  {canManage && pm.userId !== project.ownerId && (
                    <button
                      type="button"
                      onClick={() => removeMemberMutation.mutate(pm.userId)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                      title="Remove from project"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Deadlines & Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Project Deadlines</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {upcomingDeadlines.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No upcoming task deadlines.</p>
            ) : (
              upcomingDeadlines.map((t) => {
                const overdue = isTaskOverdue(t.status, t.dueDate);
                return (
                  <Link
                    key={t.id}
                    to={`/projects/${project.id}/tasks/${t.id}`}
                    className="flex items-center justify-between rounded-md border border-slate-200 p-2.5 hover:bg-slate-50"
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-900">{t.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {t.assignee?.fullName ?? 'Unassigned'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <TaskStatusBadge status={t.status} />
                      <span className={overdue ? 'text-xs font-semibold text-red-600' : 'text-xs text-slate-500'}>
                        {formatDate(t.dueDate)}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-slate-600" />
              Recent Activity
            </CardTitle>
            <Link
              to={`/projects/${project.id}/activity`}
              className="text-xs font-medium text-blue-600"
            >
              View all
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {recentActivity.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No activity yet.</p>
            ) : (
              recentActivity.slice(0, 6).map((act) => (
                <div key={act.id} className="py-2">
                  <div className="text-xs text-slate-800">
                    <span className="font-semibold">{act.actor.fullName}</span> · {act.summary}
                  </div>
                  <div className="text-[11px] text-slate-400">{formatDateTime(act.createdAt)}</div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Edit Project Dialog */}
      <Dialog open={editOpen} onClose={() => setEditOpen(false)} title="Edit Project">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            updateMutation.mutate({
              name,
              description,
              status,
              priority,
              startDate: startDate ? new Date(startDate).toISOString() : null,
              dueDate: dueDate ? new Date(dueDate).toISOString() : null,
            });
          }}
        >
          {editError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {editError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Project Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="PLANNED">Planned</option>
                <option value="ACTIVE">Active</option>
                <option value="ON_HOLD">On Hold</option>
                <option value="COMPLETED">Completed</option>
                <option value="ARCHIVED">Archived</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Priority</label>
              <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Start Date</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Due Date</label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
