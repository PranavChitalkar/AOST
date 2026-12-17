import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '@/components/common/States';
import { RoleBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { extractErrorMessage, formatDate } from '@/lib/utils';
import { orgApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function OrganizationSettingsPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const queryClient = useQueryClient();

  const orgQuery = useQuery({
    queryKey: ['organization', orgId],
    queryFn: () => orgApi.get(orgId!),
    enabled: !!orgId,
  });

  const orgListQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: orgApi.list,
  });

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (orgQuery.data) {
      setName(orgQuery.data.name);
      setDescription(orgQuery.data.description ?? '');
    }
  }, [orgQuery.data]);

  const updateMutation = useMutation({
    mutationFn: (payload: { name: string; description?: string }) => orgApi.update(orgId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization', orgId] });
      queryClient.invalidateQueries({ queryKey: ['organizations'] });
      setFeedback('Organization settings saved.');
      setErrorMsg('');
    },
    onError: (err) => {
      setFeedback('');
      setErrorMsg(extractErrorMessage(err, 'Failed to update organization'));
    },
  });

  if (!orgId || orgQuery.isLoading) return <LoadingState label="Loading organization settings..." />;
  if (orgQuery.isError || !orgQuery.data) {
    return <ErrorState message={extractErrorMessage(orgQuery.error)} />;
  }

  const currentOrgSummary = orgListQuery.data?.find((o) => o.id === orgId);
  const canEdit = currentOrgSummary?.role === 'OWNER' || currentOrgSummary?.role === 'ADMIN';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Organization Settings</h1>
        <p className="text-sm text-slate-500">
          Configure workspace metadata and review your access level.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{orgQuery.data.name}</CardTitle>
              <CardDescription>
                Slug: {orgQuery.data.slug} · Created {formatDate(orgQuery.data.createdAt)}
              </CardDescription>
            </div>
            {currentOrgSummary && <RoleBadge role={currentOrgSummary.role} />}
          </div>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setFeedback('');
              updateMutation.mutate({ name, description });
            }}
          >
            {feedback && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                {feedback}
              </div>
            )}
            {errorMsg && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Organization Name
              </label>
              <Input
                value={name}
                disabled={!canEdit}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
              <Textarea
                value={description}
                disabled={!canEdit}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your organization's mission..."
              />
            </div>

            {canEdit ? (
              <Button type="submit" variant="primary" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            ) : (
              <p className="text-xs text-slate-500">
                Only Organization Owners and Admins can edit organization settings.
              </p>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
