import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Plus, Search, Trash2 } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { PriorityBadge, ProjectStatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { extractErrorMessage, formatDate } from '@/lib/utils';
import { orgApi, projectsApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function ProjectsListPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('PLANNED');
  const [priority, setPriority] = useState('MEDIUM');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [formError, setFormError] = useState('');

  const orgsQuery = useQuery({ queryKey: ['organizations'], queryFn: orgApi.list });
  const currentOrg = orgsQuery.data?.find((o) => o.id === orgId);
  const canCreate =
    currentOrg?.role === 'OWNER' ||
    currentOrg?.role === 'ADMIN' ||
    currentOrg?.role === 'PROJECT_MANAGER';

  const projectsQuery = useQuery({
    queryKey: ['projects', orgId, search, statusFilter, includeArchived],
    queryFn: () =>
      projectsApi.list(orgId!, {
        search: search || undefined,
        status: statusFilter || undefined,
        includeArchived,
      }),
    enabled: !!orgId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => projectsApi.create(orgId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects', orgId] });
      queryClient.invalidateQueries({ queryKey: ['org-dashboard', orgId] });
      setCreateOpen(false);
      setName('');
      setDescription('');
      setStartDate('');
      setDueDate('');
      setFormError('');
    },
    onError: (err) => setFormError(extractErrorMessage(err)),
  });

  const archiveMutation = useMutation({
    mutationFn: (projectId: string) => projectsApi.archive(orgId!, projectId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects', orgId] });
      queryClient.invalidateQueries({ queryKey: ['org-dashboard', orgId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (projectId: string) => projectsApi.remove(orgId!, projectId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects', orgId] });
      queryClient.invalidateQueries({ queryKey: ['org-dashboard', orgId] });
    },
  });

  if (!orgId || projectsQuery.isLoading) return <LoadingState label="Loading projects..." />;
  if (projectsQuery.isError || !projectsQuery.data) {
    return <ErrorState message={extractErrorMessage(projectsQuery.error)} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Projects</h1>
          <p className="text-sm text-slate-500">
            Create, track, and govern team projects within your organization.
          </p>
        </div>
        {canCreate && (
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Project
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search projects..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-44"
        >
          <option value="">All Active Statuses</option>
          <option value="PLANNED">Planned</option>
          <option value="ACTIVE">Active</option>
          <option value="ON_HOLD">On Hold</option>
          <option value="COMPLETED">Completed</option>
        </Select>
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="rounded border-slate-300"
          />
          Show archived
        </label>
      </div>

      {projectsQuery.data.items.length === 0 ? (
        <EmptyState
          title="No projects found"
          description="Create a project manually or generate one with the AI Project Planner."
          action={
            canCreate ? (
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                Create First Project
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projectsQuery.data.items.map((project) => {
            const pct = project.stats?.completionPercentage ?? 0;
            return (
              <Card key={project.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/projects/${project.id}`}
                      className="text-base font-semibold text-slate-900 hover:text-blue-600"
                    >
                      {project.name}
                    </Link>
                    <ProjectStatusBadge status={project.status} />
                  </div>
                  <CardDescription className="line-clamp-2">
                    {project.description || 'No description provided.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between text-xs">
                    <PriorityBadge priority={project.priority} />
                    <span className="text-slate-500">
                      Due {formatDate(project.dueDate)}
                    </span>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-600">
                      <span>
                        {project.stats?.completedTasks ?? 0} / {project.stats?.totalTasks ?? 0} tasks
                      </span>
                      <span className="font-semibold">{pct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-blue-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                    <div className="flex gap-2">
                      <Link to={`/projects/${project.id}`}>
                        <Button variant="outline" size="sm">
                          Open
                        </Button>
                      </Link>
                      <Link to={`/projects/${project.id}/board`}>
                        <Button variant="ghost" size="sm">
                          Board
                        </Button>
                      </Link>
                    </div>
                    {canCreate && (
                      <div className="flex items-center gap-1">
                        {project.status !== 'ARCHIVED' && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Archive project"
                            onClick={() => archiveMutation.mutate(project.id)}
                          >
                            <Archive className="h-3.5 w-3.5 text-slate-500" />
                          </Button>
                        )}
                        {(currentOrg?.role === 'OWNER' || currentOrg?.role === 'ADMIN') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Delete project"
                            onClick={() => {
                              if (window.confirm(`Delete project "${project.name}"?`)) {
                                deleteMutation.mutate(project.id);
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Project Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Project"
        description="Define project scope, timeline, and priority."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate({
              name,
              description: description || undefined,
              status,
              priority,
              startDate: startDate ? new Date(startDate).toISOString() : null,
              dueDate: dueDate ? new Date(dueDate).toISOString() : null,
            });
          }}
        >
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Project Name</label>
            <Input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Customer Portal v2"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Objectives and key deliverables..."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="PLANNED">Planned</option>
                <option value="ACTIVE">Active</option>
                <option value="ON_HOLD">On Hold</option>
                <option value="COMPLETED">Completed</option>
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
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating...' : 'Create Project'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
