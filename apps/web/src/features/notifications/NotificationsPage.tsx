import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, RefreshCw } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn, extractErrorMessage, formatDateTime } from '@/lib/utils';
import { notificationsApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function NotificationsPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);

  const notifQuery = useQuery({
    queryKey: ['notifications', orgId, unreadOnly],
    queryFn: () =>
      notificationsApi.list({
        organizationId: orgId ?? undefined,
        unreadOnly,
      }),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(orgId ?? undefined),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const syncMutation = useMutation({
    mutationFn: () => notificationsApi.syncDeadlines(orgId!),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (notifQuery.isLoading) return <LoadingState label="Loading notifications..." />;
  if (notifQuery.isError || !notifQuery.data) {
    return <ErrorState message={extractErrorMessage(notifQuery.error)} />;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Notifications</h1>
          <p className="text-sm text-slate-500">
            Task assignments, mentions, comments, and deadline alerts ({notifQuery.data.unreadCount}{' '}
            unread).
          </p>
        </div>
        <div className="flex items-center gap-2">
          {orgId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Check Deadlines
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => markAllMutation.mutate()}
            disabled={markAllMutation.isPending || notifQuery.data.unreadCount === 0}
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        </div>
      </div>

      <div className="flex gap-2">
        <Button
          size="sm"
          variant={!unreadOnly ? 'default' : 'outline'}
          onClick={() => setUnreadOnly(false)}
        >
          All
        </Button>
        <Button
          size="sm"
          variant={unreadOnly ? 'default' : 'outline'}
          onClick={() => setUnreadOnly(true)}
        >
          Unread ({notifQuery.data.unreadCount})
        </Button>
      </div>

      {notifQuery.data.items.length === 0 ? (
        <EmptyState
          title="No notifications"
          description="You're all caught up on assignments, mentions, and deadlines."
        />
      ) : (
        <Card>
          <CardContent className="divide-y divide-slate-100 p-0">
            {notifQuery.data.items.map((n) => (
              <div
                key={n.id}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-3 p-4',
                  !n.isRead && 'bg-blue-50/40',
                )}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-md bg-slate-100 p-2 text-slate-600">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900">{n.title}</span>
                      <Badge variant={n.type.includes('OVERDUE') ? 'red' : 'default'}>
                        {n.type.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                    <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
                      <span>{formatDateTime(n.createdAt)}</span>
                      {n.projectId && n.entityType === 'TASK' && n.entityId && (
                        <Link
                          to={`/projects/${n.projectId}/tasks/${n.entityId}`}
                          className="font-medium text-blue-600 hover:text-blue-700"
                        >
                          View task
                        </Link>
                      )}
                    </div>
                  </div>
                </div>

                {!n.isRead && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => markReadMutation.mutate(n.id)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Mark read
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
