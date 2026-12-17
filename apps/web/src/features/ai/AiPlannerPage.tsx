import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { AiProjectPlan, Priority } from '@ai-os/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { extractErrorMessage } from '@/lib/utils';
import { aiApi, projectsApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function AiPlannerPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [projectName, setProjectName] = useState('');
  const [description, setDescription] = useState('');
  const [draftPlan, setDraftPlan] = useState<AiProjectPlan | null>(null);
  const [targetMode, setTargetMode] = useState<'new' | 'existing'>('new');
  const [existingProjectId, setExistingProjectId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const statusQuery = useQuery({
    queryKey: ['ai-status', orgId],
    queryFn: () => aiApi.status(orgId!),
    enabled: !!orgId,
  });

  const projectsQuery = useQuery({
    queryKey: ['projects', orgId],
    queryFn: () => projectsApi.list(orgId!, { pageSize: 50 }),
    enabled: !!orgId,
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      aiApi.generatePlan(orgId!, {
        projectName: projectName.trim() || undefined,
        description: description.trim(),
      }),
    onSuccess: (plan) => {
      setDraftPlan(plan);
      setErrorMsg('');
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  const approveMutation = useMutation({
    mutationFn: () =>
      aiApi.approvePlan(orgId!, {
        createNewProject: targetMode === 'new',
        projectId: targetMode === 'existing' ? existingProjectId : undefined,
        plan: draftPlan!,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['projects', orgId] });
      queryClient.invalidateQueries({ queryKey: ['org-dashboard', orgId] });
      navigate(`/projects/${res.project.id}`);
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  const updateTask = (idx: number, patch: Partial<AiProjectPlan['tasks'][number]>) => {
    if (!draftPlan) return;
    const nextTasks = draftPlan.tasks.map((t, i) => (i === idx ? { ...t, ...patch } : t));
    setDraftPlan({ ...draftPlan, tasks: nextTasks });
  };

  const removeTask = (idx: number) => {
    if (!draftPlan) return;
    const removedId = draftPlan.tasks[idx].tempId;
    const nextTasks = draftPlan.tasks
      .filter((_, i) => i !== idx)
      .map((t) => ({
        ...t,
        dependsOnTempIds: t.dependsOnTempIds.filter((d) => d !== removedId),
      }));
    setDraftPlan({ ...draftPlan, tasks: nextTasks });
  };

  const addTask = () => {
    if (!draftPlan) return;
    const nextId = `T${draftPlan.tasks.length + 1}`;
    setDraftPlan({
      ...draftPlan,
      tasks: [
        ...draftPlan.tasks,
        {
          tempId: nextId,
          title: 'New Task',
          description: '',
          milestoneTitle: draftPlan.milestones[0]?.title,
          priority: 'MEDIUM' as Priority,
          estimatedHours: 4,
          startDayOffset: 0,
          dueDayOffset: 5,
          subtasks: [],
          dependsOnTempIds: [],
        },
      ],
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">AI Project Planner</h1>
        <p className="text-sm text-slate-500">
          Describe your project to generate a Zod-validated plan with milestones, tasks, subtasks,
          priorities, and dependencies. Review and edit before creating database records.
        </p>
      </div>

      {statusQuery.data && !statusQuery.data.configured && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <div className="font-semibold">AI Provider Not Configured</div>
            <p className="mt-0.5">{statusQuery.data.message}</p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600" />
            Project Brief
          </CardTitle>
          <CardDescription>
            Provide requirements, deliverables, and constraints.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setErrorMsg('');
              generateMutation.mutate();
            }}
          >
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Project Title (optional)
              </label>
              <Input
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. B2B E-Commerce Platform"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Project Description
              </label>
              <Textarea
                rows={4}
                required
                minLength={10}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="We want to build an e-commerce website with authentication, product management, payment integration, testing, and deployment."
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={generateMutation.isPending || description.trim().length < 10}
            >
              <Sparkles className="h-4 w-4" />
              {generateMutation.isPending ? 'Generating Structured Plan...' : 'Generate Plan'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {draftPlan && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Editable Plan Preview</CardTitle>
                <CardDescription>
                  Review milestones, tasks, subtasks, and dependencies before approval.
                </CardDescription>
              </div>
              <Badge variant="blue">{draftPlan.tasks.length} Tasks</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Project Title
                </label>
                <Input
                  value={draftPlan.projectTitle}
                  onChange={(e) => setDraftPlan({ ...draftPlan, projectTitle: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Target Destination
                </label>
                <div className="flex gap-2">
                  <Select
                    value={targetMode}
                    onChange={(e) => setTargetMode(e.target.value as 'new' | 'existing')}
                  >
                    <option value="new">Create New Project</option>
                    <option value="existing">Import into Existing Project</option>
                  </Select>
                  {targetMode === 'existing' && (
                    <Select
                      value={existingProjectId}
                      onChange={(e) => setExistingProjectId(e.target.value)}
                    >
                      <option value="">Select project...</option>
                      {(projectsQuery.data?.items ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Summary</label>
              <Textarea
                rows={2}
                value={draftPlan.summary}
                onChange={(e) => setDraftPlan({ ...draftPlan, summary: e.target.value })}
              />
            </div>

            {/* Milestones */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Milestones ({draftPlan.milestones.length})
              </h3>
              <div className="grid gap-2 sm:grid-cols-3">
                {draftPlan.milestones.map((m, idx) => (
                  <div key={idx} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                    <div className="text-xs font-semibold text-slate-900">{m.title}</div>
                    <div className="mt-1 text-[11px] text-slate-500">Day +{m.dueDayOffset}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Editable Tasks */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Tasks ({draftPlan.tasks.length})
                </h3>
                <Button type="button" variant="outline" size="sm" onClick={addTask}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Task
                </Button>
              </div>

              {draftPlan.tasks.map((task, idx) => (
                <div key={task.tempId} className="rounded-md border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-1 items-center gap-2">
                      <Badge>{task.tempId}</Badge>
                      <Input
                        value={task.title}
                        onChange={(e) => updateTask(idx, { title: e.target.value })}
                        className="font-medium"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeTask(idx)}
                      className="text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <Textarea
                    rows={2}
                    value={task.description}
                    onChange={(e) => updateTask(idx, { description: e.target.value })}
                  />

                  <div className="grid gap-3 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">Priority</label>
                      <Select
                        value={task.priority}
                        onChange={(e) =>
                          updateTask(idx, { priority: e.target.value as Priority })
                        }
                        className="h-8 text-xs"
                      >
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                        <option value="URGENT">Urgent</option>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">Est. Hours</label>
                      <Input
                        type="number"
                        min="0.5"
                        step="0.5"
                        value={task.estimatedHours}
                        onChange={(e) =>
                          updateTask(idx, { estimatedHours: Number(e.target.value) || 1 })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">Start Day</label>
                      <Input
                        type="number"
                        min="0"
                        value={task.startDayOffset}
                        onChange={(e) =>
                          updateTask(idx, { startDayOffset: Number(e.target.value) || 0 })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">Due Day</label>
                      <Input
                        type="number"
                        min="0"
                        value={task.dueDayOffset}
                        onChange={(e) =>
                          updateTask(idx, { dueDayOffset: Number(e.target.value) || 1 })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      Depends on:{' '}
                      {task.dependsOnTempIds.length > 0 ? task.dependsOnTempIds.join(', ') : 'None'}
                    </span>
                    <span>Subtasks: {task.subtasks.length}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
              <Button variant="outline" onClick={() => setDraftPlan(null)}>
                Discard
              </Button>
              <Button
                variant="primary"
                onClick={() => approveMutation.mutate()}
                disabled={
                  approveMutation.isPending ||
                  (targetMode === 'existing' && !existingProjectId)
                }
              >
                <CheckCircle2 className="h-4 w-4" />
                {approveMutation.isPending
                  ? 'Creating Project Tasks...'
                  : 'Approve & Create Tasks'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
