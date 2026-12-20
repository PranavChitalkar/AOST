import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Clock, Plus, XCircle } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { extractErrorMessage, formatDateTime } from '@/lib/utils';
import { approvalsApi, orgApi, projectsApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function ApprovalsPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [entityType, setEntityType] = useState('PROJECT');
  const [projectId, setProjectId] = useState('');
  const [workflowPreset, setWorkflowPreset] = useState('PM_ADMIN');
  const [decisionComment, setDecisionComment] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState('');

  const orgsQuery = useQuery({ queryKey: ['organizations'], queryFn: orgApi.list });
  const currentOrg = orgsQuery.data?.find((o) => o.id === orgId);

  const approvalsQuery = useQuery({
    queryKey: ['approvals', orgId, statusFilter],
    queryFn: () => approvalsApi.list(orgId!, { status: statusFilter || undefined }),
    enabled: !!orgId,
  });

  const projectsQuery = useQuery({
    queryKey: ['projects', orgId],
    queryFn: () => projectsApi.list(orgId!, { pageSize: 50 }),
    enabled: !!orgId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => approvalsApi.create(orgId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['approvals', orgId] });
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setErrorMsg('');
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  const decideMutation = useMutation({
    mutationFn: ({ requestId, decision, comment }: { requestId: string; decision: string; comment?: string }) =>
      approvalsApi.decide(orgId!, requestId, { decision, comment }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['approvals', orgId] });
      setErrorMsg('');
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  if (!orgId || approvalsQuery.isLoading) return <LoadingState label="Loading approval workflows..." />;
  if (approvalsQuery.isError || !approvalsQuery.data) {
    return <ErrorState message={extractErrorMessage(approvalsQuery.error)} />;
  }

  const stepRolesMap: Record<string, string[]> = {
    PM_ONLY: ['PROJECT_MANAGER'],
    PM_ADMIN: ['PROJECT_MANAGER', 'ADMIN'],
    PM_ADMIN_OWNER: ['PROJECT_MANAGER', 'ADMIN', 'OWNER'],
  };

  const statusBadgeVariant = (status: string): 'default' | 'blue' | 'amber' | 'red' | 'emerald' => {
    if (status === 'APPROVED') return 'emerald';
    if (status === 'REJECTED') return 'red';
    if (status === 'CHANGES_REQUESTED') return 'amber';
    if (status === 'IN_REVIEW') return 'blue';
    return 'default';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Approval Workflows</h1>
          <p className="text-sm text-slate-500">
            Multi-step role-gated sign-offs for project launches, release tasks, AI plans, and scope changes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-44"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="IN_REVIEW">In Review</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="CHANGES_REQUESTED">Changes Requested</option>
          </Select>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Approval Request
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {approvalsQuery.data.length === 0 ? (
        <EmptyState
          title="No approval requests"
          description="Submit a project milestone, release gate, or AI plan for multi-stage review."
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              Create Approval Request
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {approvalsQuery.data.map((req) => {
            const activeStep = req.steps.find((s) => s.stepOrder === req.currentStep);
            const isTerminal = req.status === 'APPROVED' || req.status === 'REJECTED';
            const canDecide =
              !isTerminal &&
              activeStep &&
              (currentOrg?.role === 'OWNER' ||
                currentOrg?.role === activeStep.requiredRole ||
                (activeStep.requiredRole === 'PROJECT_MANAGER' && currentOrg?.role === 'ADMIN'));

            return (
              <Card key={req.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle>{req.title}</CardTitle>
                        <Badge variant={statusBadgeVariant(req.status)}>{req.status.replace(/_/g, ' ')}</Badge>
                        <Badge>{req.entityType.replace(/_/g, ' ')}</Badge>
                      </div>
                      <CardDescription className="mt-1">
                        Requested by <span className="font-medium text-slate-700">{req.requester.fullName}</span>
                        {req.project ? ` · Project: ${req.project.name}` : ''} ·{' '}
                        {formatDateTime(req.createdAt)}
                      </CardDescription>
                    </div>
                    <div className="text-xs font-medium text-slate-500">
                      Step {Math.min(req.currentStep, req.totalSteps)} of {req.totalSteps}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {req.description && <p className="text-sm text-slate-600">{req.description}</p>}

                  {/* Stepper */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    {req.steps.map((step) => (
                      <div
                        key={step.id}
                        className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">
                            Step {step.stepOrder}: {step.requiredRole.replace(/_/g, ' ')}
                          </span>
                          <Badge variant={statusBadgeVariant(step.status)}>
                            {step.status.replace(/_/g, ' ')}
                          </Badge>
                        </div>
                        {step.approver && (
                          <div className="mt-1.5 text-slate-600">
                            Reviewed by {step.approver.fullName}
                          </div>
                        )}
                        {step.comment && (
                          <div className="mt-1 italic text-slate-500">&ldquo;{step.comment}&rdquo;</div>
                        )}
                      </div>
                    ))}
                  </div>

                  {canDecide && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      <Input
                        placeholder="Optional reviewer note..."
                        value={decisionComment[req.id] ?? ''}
                        onChange={(e) =>
                          setDecisionComment((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        className="max-w-sm h-8 text-xs"
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={decideMutation.isPending}
                        onClick={() =>
                          decideMutation.mutate({
                            requestId: req.id,
                            decision: 'APPROVED',
                            comment: decisionComment[req.id],
                          })
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve Step {req.currentStep}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={decideMutation.isPending}
                        onClick={() =>
                          decideMutation.mutate({
                            requestId: req.id,
                            decision: 'CHANGES_REQUESTED',
                            comment: decisionComment[req.id],
                          })
                        }
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Request Changes
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={decideMutation.isPending}
                        onClick={() =>
                          decideMutation.mutate({
                            requestId: req.id,
                            decision: 'REJECTED',
                            comment: decisionComment[req.id],
                          })
                        }
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Submit Approval Request"
        description="Route a project or release decision through role-based approvers."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate({
              title,
              description: description || undefined,
              entityType,
              entityId: projectId || orgId,
              projectId: projectId || undefined,
              stepRoles: stepRolesMap[workflowPreset],
            });
          }}
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Request Title</label>
            <Input
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Production Release v2.4 Sign-off"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Entity Type</label>
              <Select value={entityType} onChange={(e) => setEntityType(e.target.value)}>
                <option value="PROJECT">Project</option>
                <option value="TASK">Task</option>
                <option value="AI_PLAN">AI Plan</option>
                <option value="BUDGET_CHANGE">Budget / Scope Change</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Approval Chain</label>
              <Select value={workflowPreset} onChange={(e) => setWorkflowPreset(e.target.value)}>
                <option value="PM_ONLY">1-Step (Project Manager)</option>
                <option value="PM_ADMIN">2-Step (PM → Admin)</option>
                <option value="PM_ADMIN_OWNER">3-Step (PM → Admin → Owner)</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Linked Project (optional)
            </label>
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">None / Org-wide</option>
              {(projectsQuery.data?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Justification</label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide rollout notes, QA evidence, or scope impact..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={createMutation.isPending}>
              <ClipboardCheck className="h-4 w-4" />
              {createMutation.isPending ? 'Submitting...' : 'Submit Request'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
