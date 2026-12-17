import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { extractErrorMessage, formatDateTime } from '@/lib/utils';
import { activityApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function ProjectActivityPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const orgId = useAuthStore((s) => s.activeOrganizationId);

  const activityQuery = useQuery({
    queryKey: ['activity', orgId, projectId],
    queryFn: () => activityApi.listProject(orgId!, projectId!, { pageSize: 50 }),
    enabled: !!orgId && !!projectId,
  });

  if (!orgId || !projectId || activityQuery.isLoading) {
    return <LoadingState label="Loading project activity..." />;
  }
  if (activityQuery.isError || !activityQuery.data) {
    return <ErrorState message={extractErrorMessage(activityQuery.error)} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Project Activity</h1>
        <p className="text-sm text-slate-500">
          Chronological audit feed of project, task, dependency, and comment events.
        </p>
      </div>

      {activityQuery.data.items.length === 0 ? (
        <EmptyState title="No activity recorded yet" description="Actions on this project will appear here." />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Timeline ({activityQuery.data.total})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {activityQuery.data.items.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <div className="text-sm text-slate-800">
                    <span className="font-semibold">{item.actor.fullName}</span> · {item.summary}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {item.action} · {item.entityType}
                  </div>
                </div>
                <span className="text-xs text-slate-400">{formatDateTime(item.createdAt)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
