import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, ShieldAlert } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, LoadingState } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { extractErrorMessage, formatDateTime } from '@/lib/utils';
import { analyticsApi, auditApi, orgApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function AnalyticsAuditPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const [severity, setSeverity] = useState('');
  const [search, setSearch] = useState('');

  const orgsQuery = useQuery({ queryKey: ['organizations'], queryFn: orgApi.list });
  const currentOrg = orgsQuery.data?.find((o) => o.id === orgId);
  const canViewAudit =
    currentOrg?.role === 'OWNER' ||
    currentOrg?.role === 'ADMIN' ||
    currentOrg?.role === 'PROJECT_MANAGER';

  const analyticsQuery = useQuery({
    queryKey: ['analytics', orgId],
    queryFn: () => analyticsApi.getOrgAnalytics(orgId!),
    enabled: !!orgId,
  });

  const auditQuery = useQuery({
    queryKey: ['audit-logs', orgId, severity, search],
    queryFn: () =>
      auditApi.list(orgId!, {
        pageSize: 30,
        severity: severity || undefined,
        search: search || undefined,
      }),
    enabled: !!orgId && canViewAudit,
  });

  const handleExportCsv = async () => {
    if (!orgId) return;
    const csv = await auditApi.exportCsv(orgId);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-logs-${orgId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!orgId || analyticsQuery.isLoading) {
    return <LoadingState label="Computing organization analytics..." />;
  }
  if (analyticsQuery.isError || !analyticsQuery.data) {
    return <ErrorState message={extractErrorMessage(analyticsQuery.error)} />;
  }

  const { summary, velocityTrend, workloadByMember, projectHealth, approvalsSummary } =
    analyticsQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Analytics &amp; Compliance Audit</h1>
        <p className="text-sm text-slate-500">
          Organization delivery velocity, team workload balance, project health, and immutable audit trail.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Team Size</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{summary.totalMembers}</div>
            <div className="text-xs text-slate-500">{summary.totalProjects} active projects</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Tasks Delivered</div>
            <div className="mt-1 text-2xl font-bold text-emerald-700">
              {summary.completedTasks} / {summary.totalTasks}
            </div>
            <div className="text-xs text-slate-500">{summary.overdueTasks} overdue</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Planned Effort</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{summary.totalEstimatedHours}h</div>
            <div className="text-xs text-slate-500">Across top-level tasks</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Pending Approvals</div>
            <div className="mt-1 text-2xl font-bold text-blue-600">{approvalsSummary.pending}</div>
            <div className="text-xs text-slate-500">{approvalsSummary.approved} approved</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Avg Approval Turnaround</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {approvalsSummary.avgDecisionHours}h
            </div>
            <div className="text-xs text-slate-500">{approvalsSummary.total} total requests</div>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>14-Day Task Velocity</CardTitle>
            <CardDescription>Daily tasks created vs. completed</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={velocityTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="created" stroke="#2563eb" strokeWidth={2} name="Created" />
                <Line type="monotone" dataKey="completed" stroke="#059669" strokeWidth={2} name="Completed" />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Team Workload Distribution (Top 10)</CardTitle>
            <CardDescription>Open vs. completed tasks per team member</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={workloadByMember.slice(0, 10)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="fullName"
                  tick={{ fontSize: 10 }}
                  tickFormatter={(v: string) => v.split(' ')[0]}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="completedCount" stackId="a" fill="#059669" name="Completed" />
                <Bar dataKey="openCount" stackId="a" fill="#2563eb" name="Open" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Project Health Scorecards */}
      <Card>
        <CardHeader>
          <CardTitle>Project Health Scorecards</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Project</th>
                <th className="py-2.5 pr-4">Owner</th>
                <th className="py-2.5 pr-4">Progress</th>
                <th className="py-2.5 pr-4">Overdue</th>
                <th className="py-2.5 pr-4">Blocked</th>
                <th className="py-2.5">Health</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projectHealth.map((p) => (
                <tr key={p.projectId}>
                  <td className="py-2.5 pr-4 font-medium text-slate-900">{p.name}</td>
                  <td className="py-2.5 pr-4 text-xs text-slate-600">{p.ownerName}</td>
                  <td className="py-2.5 pr-4 text-xs">
                    {p.completedTasks}/{p.totalTasks} ({p.completionPercentage}%)
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-red-600">{p.overdueTasks}</td>
                  <td className="py-2.5 pr-4 text-xs text-amber-700">{p.blockedTasks}</td>
                  <td className="py-2.5">
                    <Badge
                      variant={
                        p.health === 'CRITICAL'
                          ? 'red'
                          : p.health === 'AT_RISK'
                            ? 'amber'
                            : 'emerald'
                      }
                    >
                      {p.health.replace('_', ' ')}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Enterprise Audit Trail */}
      {canViewAudit && (
        <Card>
          <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-slate-700" />
                Governance Audit Logs
              </CardTitle>
              <CardDescription>
                Role changes, member removals, approvals, and critical configuration events.
              </CardDescription>
            </div>
            {(currentOrg?.role === 'OWNER' || currentOrg?.role === 'ADMIN') && (
              <Button variant="outline" size="sm" onClick={handleExportCsv}>
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-3">
              <Input
                placeholder="Search action, resource, or actor email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="max-w-xs"
              />
              <Select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="w-40"
              >
                <option value="">All Severities</option>
                <option value="INFO">Info</option>
                <option value="WARNING">Warning</option>
                <option value="CRITICAL">Critical</option>
              </Select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Timestamp</th>
                    <th className="px-3 py-2">Severity</th>
                    <th className="px-3 py-2">Actor</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Resource</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(auditQuery.data?.items ?? []).map((log) => (
                    <tr key={log.id}>
                      <td className="px-3 py-2 text-slate-500">{formatDateTime(log.createdAt)}</td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            log.severity === 'CRITICAL'
                              ? 'red'
                              : log.severity === 'WARNING'
                                ? 'amber'
                                : 'default'
                          }
                        >
                          {log.severity}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-slate-800">
                        {log.actor?.fullName ?? log.actorEmail ?? 'System'}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-700">{log.action}</td>
                      <td className="px-3 py-2 text-slate-600">
                        {log.resourceType} ({log.resourceId.slice(0, 8)}…)
                      </td>
                    </tr>
                  ))}
                  {(auditQuery.data?.items ?? []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                        No audit events match your filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
