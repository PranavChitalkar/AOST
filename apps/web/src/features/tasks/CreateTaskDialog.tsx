import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { extractErrorMessage } from '@/lib/utils';
import { membersApi, tasksApi } from '@/services/endpoints';

interface CreateTaskDialogProps {
  open: boolean;
  onClose: () => void;
  orgId: string;
  projectId: string;
  defaultStatus?: string;
}

export function CreateTaskDialog({
  open,
  onClose,
  orgId,
  projectId,
  defaultStatus = 'TODO',
}: CreateTaskDialogProps) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [status, setStatus] = useState(defaultStatus);
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [estimatedEffortHours, setEstimatedEffortHours] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const membersQuery = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => membersApi.list(orgId),
    enabled: open && !!orgId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => tasksApi.create(orgId, projectId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-dashboard', orgId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['dependencies', orgId, projectId] });
      setTitle('');
      setDescription('');
      setMilestoneTitle('');
      setAssigneeId('');
      setStartDate('');
      setDueDate('');
      setEstimatedEffortHours('');
      setErrorMsg('');
      onClose();
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  return (
    <Dialog open={open} onClose={onClose} title="Create Task">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate({
            title,
            description: description || undefined,
            milestoneTitle: milestoneTitle || undefined,
            assigneeId: assigneeId || null,
            priority,
            status,
            startDate: startDate ? new Date(startDate).toISOString() : null,
            dueDate: dueDate ? new Date(dueDate).toISOString() : null,
            estimatedEffortHours: estimatedEffortHours ? Number(estimatedEffortHours) : null,
          });
        }}
      >
        {errorMsg && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
          <Input
            required
            minLength={2}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Build REST API endpoint"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Acceptance criteria and implementation notes..."
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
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
            <label className="mb-1 block text-xs font-medium text-slate-700">Assignee</label>
            <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Unassigned</option>
              {(membersQuery.data ?? []).map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.user.fullName}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Estimated Hours
            </label>
            <Input
              type="number"
              step="0.5"
              min="0"
              value={estimatedEffortHours}
              onChange={(e) => setEstimatedEffortHours(e.target.value)}
              placeholder="8"
            />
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

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Milestone (optional)
          </label>
          <Input
            value={milestoneTitle}
            onChange={(e) => setMilestoneTitle(e.target.value)}
            placeholder="e.g. Phase 1: Foundation"
          />
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Creating...' : 'Create Task'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
