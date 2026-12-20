import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AlertTriangle, Clock, GitBranch, Plus, Trash2 } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { TaskStatusBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { extractErrorMessage } from '@/lib/utils';
import { dependenciesApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function DependencyGraphPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const queryClient = useQueryClient();

  const [predecessorId, setPredecessorId] = useState('');
  const [successorId, setSuccessorId] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [highlightCpm, setHighlightCpm] = useState(true);
  const [depError, setDepError] = useState('');

  const graphQuery = useQuery({
    queryKey: ['dependencies', orgId, projectId],
    queryFn: () => dependenciesApi.getGraph(orgId!, projectId!),
    enabled: !!orgId && !!projectId,
  });

  const cpmQuery = useQuery({
    queryKey: ['critical-path', orgId, projectId],
    queryFn: () => dependenciesApi.getCriticalPath(orgId!, projectId!),
    enabled: !!orgId && !!projectId,
  });

  const impactQuery = useQuery({
    queryKey: ['dependency-impact', orgId, projectId, selectedTaskId],
    queryFn: () => dependenciesApi.getImpact(orgId!, projectId!, selectedTaskId),
    enabled: !!orgId && !!projectId && !!selectedTaskId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: { predecessorId: string; successorId: string }) =>
      dependenciesApi.create(orgId!, projectId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dependencies', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['critical-path', orgId, projectId] });
      setPredecessorId('');
      setSuccessorId('');
      setDepError('');
    },
    onError: (err) => setDepError(extractErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (dependencyId: string) =>
      dependenciesApi.remove(orgId!, projectId!, dependencyId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dependencies', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['critical-path', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['dependency-impact'] });
    },
  });

  const affectedSet = useMemo(() => {
    return new Set((impactQuery.data?.affectedTasks ?? []).map((t) => t.id));
  }, [impactQuery.data]);

  const criticalSet = useMemo(() => {
    if (!highlightCpm) return new Set<string>();
    return new Set(cpmQuery.data?.criticalTaskIds ?? []);
  }, [cpmQuery.data, highlightCpm]);

  const { flowNodes, flowEdges } = useMemo(() => {
    const data = graphQuery.data;
    if (!data) return { flowNodes: [] as Node[], flowEdges: [] as Edge[] };

    // Deterministic layered layout via topological depth
    const inDegree = new Map<string, number>();
    const children = new Map<string, string[]>();
    for (const n of data.nodes) {
      inDegree.set(n.id, 0);
      children.set(n.id, []);
    }
    for (const e of data.edges) {
      inDegree.set(e.successorId, (inDegree.get(e.successorId) ?? 0) + 1);
      children.get(e.predecessorId)?.push(e.successorId);
    }

    const levelMap = new Map<string, number>();
    const queue: string[] = [];
    for (const n of data.nodes) {
      if ((inDegree.get(n.id) ?? 0) === 0) {
        levelMap.set(n.id, 0);
        queue.push(n.id);
      }
    }
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curLvl = levelMap.get(cur) ?? 0;
      for (const nxt of children.get(cur) ?? []) {
        levelMap.set(nxt, Math.max(levelMap.get(nxt) ?? 0, curLvl + 1));
        inDegree.set(nxt, (inDegree.get(nxt) ?? 1) - 1);
        if ((inDegree.get(nxt) ?? 0) <= 0) {
          queue.push(nxt);
        }
      }
    }

    const byLevel = new Map<number, typeof data.nodes>();
    for (const n of data.nodes) {
      const lvl = levelMap.get(n.id) ?? 0;
      if (!byLevel.has(lvl)) byLevel.set(lvl, []);
      byLevel.get(lvl)!.push(n);
    }

    const nodes: Node[] = [];
    for (const [lvl, list] of byLevel.entries()) {
      list.forEach((n, idx) => {
        const isSelected = n.id === selectedTaskId;
        const isImpacted = affectedSet.has(n.id);
        const isCritical = criticalSet.has(n.id);
        const borderColor = isSelected
          ? '#2563eb'
          : isImpacted
            ? '#d97706'
            : isCritical
              ? '#e11d48'
              : n.isBlocked
                ? '#dc2626'
                : n.status === 'COMPLETED'
                  ? '#059669'
                  : '#cbd5e1';

        nodes.push({
          id: n.id,
          position: { x: lvl * 280 + 40, y: idx * 120 + 40 },
          data: {
            label: (
              <div className="text-left">
                <div className="text-xs font-semibold text-slate-900">{n.title}</div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500">
                  <span>{n.status.replace(/_/g, ' ')}</span>
                  {isCritical && (
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-700">
                      Critical
                    </span>
                  )}
                  {n.isBlocked && (
                    <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-700">
                      Blocked
                    </span>
                  )}
                  {isImpacted && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                      Impacted
                    </span>
                  )}
                </div>
              </div>
            ),
          },
          style: {
            width: 220,
            background: '#ffffff',
            border: `2px solid ${borderColor}`,
            borderRadius: 8,
            padding: 10,
          },
        });
      });
    }

    const edges: Edge[] = data.edges.map((e) => {
      const isCritEdge = criticalSet.has(e.predecessorId) && criticalSet.has(e.successorId);
      const isImpEdge = affectedSet.has(e.successorId);
      return {
        id: e.id,
        source: e.predecessorId,
        target: e.successorId,
        animated: isImpEdge || isCritEdge,
        markerEnd: { type: MarkerType.ArrowClosed },
        style: {
          stroke: isImpEdge ? '#d97706' : isCritEdge ? '#e11d48' : '#64748b',
          strokeWidth: isImpEdge || isCritEdge ? 2.2 : 1.5,
        },
      };
    });

    return { flowNodes: nodes, flowEdges: edges };
  }, [graphQuery.data, selectedTaskId, affectedSet, criticalSet]);

  if (!orgId || !projectId || graphQuery.isLoading) {
    return <LoadingState label="Loading dependency graph..." />;
  }
  if (graphQuery.isError || !graphQuery.data) {
    return <ErrorState message={extractErrorMessage(graphQuery.error)} />;
  }

  const { nodes, edges } = graphQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Task Dependency &amp; Critical Path Graph</h1>
          <p className="text-sm text-slate-500">
            Visualize task ordering, prevent circular cycles, analyze critical path slack, and trace downstream delay impact.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {cpmQuery.data && (
            <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs">
              <Clock className="h-3.5 w-3.5 text-rose-600" />
              <span>
                Critical Path Duration:{' '}
                <strong className="text-slate-900">{cpmQuery.data.projectDurationHours}h</strong> (
                {cpmQuery.data.estimatedDays} days)
              </span>
            </div>
          )}
          <label className="flex items-center gap-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={highlightCpm}
              onChange={(e) => setHighlightCpm(e.target.checked)}
              className="rounded border-slate-300"
            />
            Highlight Critical Path
          </label>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Create Dependency */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-blue-600" />
              Create Dependency Link
            </CardTitle>
            <CardDescription>
              Predecessor must finish before Successor. Circular dependencies are automatically blocked.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {depError && (
              <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {depError}
              </div>
            )}
            <form
              className="grid gap-3 sm:grid-cols-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!predecessorId || !successorId) return;
                createMutation.mutate({ predecessorId, successorId });
              }}
            >
              <Select value={predecessorId} onChange={(e) => setPredecessorId(e.target.value)}>
                <option value="">Select Predecessor...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title}
                  </option>
                ))}
              </Select>
              <Select value={successorId} onChange={(e) => setSuccessorId(e.target.value)}>
                <option value="">Select Dependent (Successor)...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title}
                  </option>
                ))}
              </Select>
              <Button
                type="submit"
                variant="primary"
                disabled={!predecessorId || !successorId || createMutation.isPending}
              >
                <Plus className="h-4 w-4" />
                Add Dependency
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Downstream Impact Selector */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Delay Impact Analyzer
            </CardTitle>
            <CardDescription>Click a node or choose a task to trace affected tasks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Select value={selectedTaskId} onChange={(e) => setSelectedTaskId(e.target.value)}>
              <option value="">Select a task to analyze...</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </Select>
            {selectedTaskId && impactQuery.data && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs">
                <div className="font-semibold text-amber-900">
                  {impactQuery.data.affectedCount} downstream task(s) affected
                </div>
                {impactQuery.data.affectedTasks.length > 0 && (
                  <ul className="mt-1.5 space-y-1 text-amber-800">
                    {impactQuery.data.affectedTasks.map((t) => (
                      <li key={t.id}>
                        · {t.title} (depth {t.depth})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* React Flow Canvas */}
      {nodes.length === 0 ? (
        <EmptyState
          title="No tasks in this project"
          description="Create tasks first to build and visualize dependencies."
        />
      ) : (
        <Card>
          <CardContent className="h-[460px] p-0">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              fitView
              onNodeClick={(_, node) => setSelectedTaskId(node.id)}
            >
              <Background />
              <Controls />
              <MiniMap />
            </ReactFlow>
          </CardContent>
        </Card>
      )}

      {/* CPM Schedule Table */}
      {cpmQuery.data && cpmQuery.data.schedule.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Critical Path Schedule (CPM Forward &amp; Backward Pass)</CardTitle>
            <CardDescription>
              Tasks with 0h slack lie on the critical path and directly determine total project duration.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Task</th>
                  <th className="px-3 py-2">Duration</th>
                  <th className="px-3 py-2">Early (ES–EF)</th>
                  <th className="px-3 py-2">Late (LS–LF)</th>
                  <th className="px-3 py-2">Slack</th>
                  <th className="px-3 py-2">Critical</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cpmQuery.data.schedule.map((row) => (
                  <tr key={row.id} className={row.isCritical ? 'bg-rose-50/40' : ''}>
                    <td className="px-3 py-2 font-medium text-slate-900">{row.title}</td>
                    <td className="px-3 py-2 text-slate-600">{row.durationHours}h</td>
                    <td className="px-3 py-2 text-slate-600">
                      {row.earlyStart}h – {row.earlyFinish}h
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {row.lateStart}h – {row.lateFinish}h
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-700">{row.slackHours}h</td>
                    <td className="px-3 py-2">
                      {row.isCritical ? (
                        <Badge variant="red">Critical Path</Badge>
                      ) : (
                        <Badge>Float</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Existing Dependency Edges */}
      <Card>
        <CardHeader>
          <CardTitle>Active Dependencies ({edges.length})</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-slate-100">
          {edges.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">No task dependencies defined yet.</p>
          ) : (
            edges.map((edge) => (
              <div key={edge.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium text-slate-900">{edge.predecessor.title}</span>
                  <TaskStatusBadge status={edge.predecessor.status} />
                  <span className="text-slate-400">→</span>
                  <span className="font-medium text-slate-900">{edge.successor.title}</span>
                  <TaskStatusBadge status={edge.successor.status} />
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeMutation.mutate(edge.id)}
                  className="text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
