import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderKanban,
  ListTodo,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, LoadingState } from '@/components/common/States';
import { PriorityBadge, ProjectStatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { extractErrorMessage, formatDate, formatDateTime, isTaskOverdue } from '@/lib/utils';
import { orgApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function DashboardPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);

  const dashboardQuery = useQuery({
    queryKey: ['org-dashboard', orgId],
    queryFn: () => orgApi.dashboard(orgId!),
    enabled: !!orgId,
  });

  if (!orgId) {
    return <LoadingState label="Selecting organization..." />;
  }
  if (dashboardQuery.isLoading) {
    return <LoadingState label="Loading workspace metrics..." />;
  }
  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <ErrorState
        message={extractErrorMessage(dashboardQuery.error, 'Failed to load dashboard')}
        onRetry={() => dashboardQuery.refetch()}
      />
    );
  }

  const { stats, statusBreakdown, upcomingDeadlines, projects, recentActivity } = dashboardQuery.data;

  const chartData = statusBreakdown.map((item) => ({
    name: item.status.replace(/_/g, ' '),
    count: item.count,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Workspace Overview</h1>
          <p className="text-sm text-slate-500">
            Real-time project health, task progress, and team activity across your organization.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/ai/planner">
            <Button variant="outline" size="sm">
              <Sparkles className="h-4 w-4 text-blue-600" />
              AI Project Planner
            </Button>
          </Link>
          <Link to="/projects">
            <Button variant="primary" size="sm">
              <FolderKanban className="h-4 w-4" />
              Manage Projects
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Tasks</span>
              <ListTodo className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{stats.totalTasks}</div>
            <div className="mt-1 text-xs text-slate-500">
              Across {stats.totalProjects} projects ({stats.activeProjects} active)
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Completed</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{stats.completedTasks}</div>
            <div className="mt-1 text-xs text-emerald-700">{stats.completionPercentage}% completion</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Pending Tasks</span>
              <Clock className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{stats.pendingTasks}</div>
            <div className="mt-1 text-xs text-slate-500">{stats.blockedTasks} blocked</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Overdue Tasks</span>
              <AlertTriangle className="h-4 w-4 text-red-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-red-600">{stats.overdueTasks}</div>
            <div className="mt-1 text-xs text-slate-500">Requires attention</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Overall Progress</span>
              <span className="text-xs font-semibold text-blue-600">
                {stats.completionPercentage}%
              </span>
            </div>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-blue-600 transition-all"
                style={{ width: `${stats.completionPercentage}%` }}
              />
            </div>
            <div className="mt-2 text-xs text-slate-500">
              {stats.completedTasks} of {stats.totalTasks} tasks done
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Chart & Deadlines */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Task Distribution by Status</CardTitle>
            <CardDescription>Live count of tasks across workflow stages</CardDescription>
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

        <Card>
          <CardHeader>
            <CardTitle>Upcoming & Overdue Deadlines</CardTitle>
            <CardDescription>Next tasks requiring delivery</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {upcomingDeadlines.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No upcoming task deadlines.</p>
            ) : (
              upcomingDeadlines.map((task) => {
                const overdue = isTaskOverdue(task.status, task.dueDate);
                return (
                  <Link
                    key={task.id}
                    to={`/projects/${task.projectId}/tasks/${task.id}`}
                    className="block rounded-md border border-slate-200 p-2.5 hover:bg-slate-50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-slate-900">{task.title}</span>
                      <PriorityBadge priority={task.priority} />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">{task.project?.name}</span>
                      <span className={overdue ? 'font-semibold text-red-600' : 'text-slate-500'}>
                        {overdue ? 'Overdue · ' : ''}
                        {formatDate(task.dueDate)}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Projects & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Active Projects</CardTitle>
              <CardDescription>Jump into a project workspace</CardDescription>
            </div>
            <Link to="/projects" className="flex items-center gap-1 text-xs font-medium text-blue-600">
              All projects <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {projects.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No projects yet. Create one or use the AI Project Planner.
              </p>
            ) : (
              projects.map((p) => (
                <Link
                  key={p.id}
                  to={`/projects/${p.id}`}
                  className="flex items-center justify-between py-3 hover:bg-slate-50/60"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900">{p.name}</div>
                    <div className="text-xs text-slate-500">
                      Owner: {p.owner.fullName} · Due {formatDate(p.dueDate)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <ProjectStatusBadge status={p.status} />
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Latest updates across your organization</CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {recentActivity.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No recent activity logged.</p>
            ) : (
              recentActivity.map((act) => (
                <div key={act.id} className="py-2.5">
                  <div className="text-xs text-slate-800">
                    <span className="font-semibold">{act.actor.fullName}</span> · {act.summary}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                    {act.project && <span>{act.project.name}</span>}
                    <span>{formatDateTime(act.createdAt)}</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
