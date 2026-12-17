import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/common/States';
import { extractErrorMessage } from '@/lib/utils';
import { membersApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function InviteAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { accessToken, setActiveOrganizationId } = useAuthStore();
  const [errorMsg, setErrorMsg] = useState('');

  const inviteQuery = useQuery({
    queryKey: ['invitation-preview', token],
    queryFn: () => membersApi.previewInvitation(token!),
    enabled: !!token,
  });

  const acceptMutation = useMutation({
    mutationFn: () => membersApi.acceptInvitation(token!),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['organizations'] });
      setActiveOrganizationId(res.organizationId);
      navigate('/dashboard');
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err, 'Unable to accept invitation')),
  });

  if (inviteQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoadingState label="Validating invitation..." />
      </div>
    );
  }

  if (inviteQuery.isError || !inviteQuery.data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md">
          <ErrorState message={extractErrorMessage(inviteQuery.error, 'Invitation is invalid or expired.')} />
        </div>
      </div>
    );
  }

  const invite = inviteQuery.data;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Building2 className="h-5 w-5" />
          </div>
          <CardTitle>Join {invite.organization.name}</CardTitle>
          <CardDescription>
            {invite.invitedBy?.fullName ?? 'A team administrator'} invited you as{' '}
            <span className="font-semibold text-slate-800">{invite.role.replace(/_/g, ' ')}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {errorMsg && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {accessToken ? (
            <Button
              variant="primary"
              className="w-full"
              onClick={() => acceptMutation.mutate()}
              disabled={acceptMutation.isPending}
            >
              {acceptMutation.isPending ? 'Joining...' : 'Accept Invitation & Enter Workspace'}
            </Button>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-slate-600">
                Sign in or register an account to accept this organization invitation.
              </p>
              <div className="flex gap-2">
                <Link to="/login" className="flex-1">
                  <Button variant="primary" className="w-full">
                    Sign in
                  </Button>
                </Link>
                <Link to="/register" className="flex-1">
                  <Button variant="outline" className="w-full">
                    Register
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
