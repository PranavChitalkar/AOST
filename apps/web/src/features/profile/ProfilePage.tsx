import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { extractErrorMessage, formatDateTime } from '@/lib/utils';
import { authApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function ProfilePage() {
  const setUser = useAuthStore((s) => s.setUser);
  const [fullName, setFullName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const meQuery = useQuery({ queryKey: ['me'], queryFn: authApi.me });
  const sessionsQuery = useQuery({ queryKey: ['sessions'], queryFn: authApi.sessions });

  useEffect(() => {
    if (meQuery.data) {
      setFullName(meQuery.data.fullName);
      setJobTitle(meQuery.data.jobTitle ?? '');
      setAvatarUrl(meQuery.data.avatarUrl ?? '');
      setUser(meQuery.data);
    }
  }, [meQuery.data, setUser]);

  const updateMutation = useMutation({
    mutationFn: authApi.updateProfile,
    onSuccess: (updated) => {
      setUser(updated);
      setFeedback('Profile updated successfully.');
      setErrorMsg('');
    },
    onError: (err) => {
      setFeedback('');
      setErrorMsg(extractErrorMessage(err));
    },
  });

  if (meQuery.isLoading) return <LoadingState label="Loading profile..." />;
  if (meQuery.isError || !meQuery.data) {
    return <ErrorState message={extractErrorMessage(meQuery.error)} />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">User Profile</h1>
        <p className="text-sm text-slate-500">Manage your personal details and active sessions.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{meQuery.data.fullName}</CardTitle>
          <CardDescription>{meQuery.data.email}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setFeedback('');
              updateMutation.mutate({ fullName, jobTitle, avatarUrl });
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
              <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Job Title</label>
              <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Avatar URL</label>
              <Input
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>

            <Button type="submit" variant="primary" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Saving...' : 'Save Profile'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active Refresh Sessions</CardTitle>
          <CardDescription>Recent authenticated devices</CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-slate-100">
          {(sessionsQuery.data ?? []).map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
              <div>
                <div className="font-medium text-slate-800">{s.userAgent || 'Browser / API Client'}</div>
                <div className="text-slate-500">IP: {s.ipAddress || 'unknown'}</div>
              </div>
              <div className="text-slate-400">
                Started {formatDateTime(s.createdAt)} · Expires {formatDateTime(s.expiresAt)}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
