import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2, Mail, Trash2, UserPlus } from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/common/States';
import { RoleBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { extractErrorMessage, formatDate } from '@/lib/utils';
import { membersApi, orgApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

const ROLES = ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'MEMBER'] as const;

export function TeamMembersPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const queryClient = useQueryClient();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<string>('MEMBER');
  const [addEmail, setAddEmail] = useState('');
  const [addRole, setAddRole] = useState<string>('MEMBER');
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const orgListQuery = useQuery({ queryKey: ['organizations'], queryFn: orgApi.list });
  const currentOrg = orgListQuery.data?.find((o) => o.id === orgId);
  const isAdmin = currentOrg?.role === 'OWNER' || currentOrg?.role === 'ADMIN';

  const membersQuery = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => membersApi.list(orgId!),
    enabled: !!orgId,
  });

  const invitationsQuery = useQuery({
    queryKey: ['invitations', orgId],
    queryFn: () => membersApi.listInvitations(orgId!),
    enabled: !!orgId && isAdmin,
  });

  const addMemberMutation = useMutation({
    mutationFn: (payload: { email: string; role: string }) => membersApi.add(orgId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['members', orgId] });
      setAddEmail('');
      setFeedback('Member added directly to the organization.');
      setErrorMsg('');
    },
    onError: (err) => {
      setFeedback('');
      setErrorMsg(extractErrorMessage(err));
    },
  });

  const createInviteMutation = useMutation({
    mutationFn: (payload: { email?: string; role: string }) =>
      membersApi.createInvitation(orgId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invitations', orgId] });
      setInviteEmail('');
      setFeedback('Invitation created. Share the invitation link below.');
      setErrorMsg('');
    },
    onError: (err) => {
      setFeedback('');
      setErrorMsg(extractErrorMessage(err));
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: string }) =>
      membersApi.updateRole(orgId!, memberId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['members', orgId] });
      setErrorMsg('');
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) => membersApi.remove(orgId!, memberId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['members', orgId] });
      setErrorMsg('');
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  const revokeMutation = useMutation({
    mutationFn: (invId: string) => membersApi.revokeInvitation(orgId!, invId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['invitations', orgId] }),
  });

  if (!orgId || membersQuery.isLoading) return <LoadingState label="Loading team members..." />;
  if (membersQuery.isError || !membersQuery.data) {
    return <ErrorState message={extractErrorMessage(membersQuery.error)} />;
  }

  const copyLink = async (token: string, id: string) => {
    const url = `${window.location.origin}/invite/${token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Team Members</h1>
        <p className="text-sm text-slate-500">
          Manage organization membership, roles, and invitations.
        </p>
      </div>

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

      {isAdmin && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-blue-600" />
                Invite by Email or Link
              </CardTitle>
              <CardDescription>
                Leave email blank to generate a shareable invitation link.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="flex flex-col gap-3 sm:flex-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  createInviteMutation.mutate({
                    email: inviteEmail.trim() || undefined,
                    role: inviteRole,
                  });
                }}
              >
                <Input
                  type="email"
                  placeholder="colleague@company.com (optional)"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
                <Select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="sm:w-44"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r.replace(/_/g, ' ')}
                    </option>
                  ))}
                </Select>
                <Button type="submit" variant="primary" disabled={createInviteMutation.isPending}>
                  {inviteEmail.trim() ? 'Send Invite' : 'Create Link'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-slate-700" />
                Add Existing User Directly
              </CardTitle>
              <CardDescription>
                Add someone who already has an account on the platform.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="flex flex-col gap-3 sm:flex-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!addEmail.trim()) return;
                  addMemberMutation.mutate({ email: addEmail.trim(), role: addRole });
                }}
              >
                <Input
                  type="email"
                  required
                  placeholder="registered-user@company.com"
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                />
                <Select
                  value={addRole}
                  onChange={(e) => setAddRole(e.target.value)}
                  className="sm:w-44"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r.replace(/_/g, ' ')}
                    </option>
                  ))}
                </Select>
                <Button type="submit" variant="default" disabled={addMemberMutation.isPending}>
                  Add Member
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Members Table */}
      <Card>
        <CardHeader>
          <CardTitle>Active Members ({membersQuery.data.length})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Member</th>
                <th className="py-2.5 pr-4">Title</th>
                <th className="py-2.5 pr-4">Role</th>
                <th className="py-2.5 pr-4">Joined</th>
                {isAdmin && <th className="py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {membersQuery.data.map((m) => (
                <tr key={m.id}>
                  <td className="py-3 pr-4">
                    <div className="font-medium text-slate-900">
                      {m.user.fullName}{' '}
                      {m.userId === currentUserId && (
                        <span className="text-xs text-slate-400">(you)</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">{m.user.email}</div>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600">{m.user.jobTitle || '—'}</td>
                  <td className="py-3 pr-4">
                    {isAdmin ? (
                      <Select
                        value={m.role}
                        onChange={(e) => roleMutation.mutate({ memberId: m.id, role: e.target.value })}
                        className="h-8 w-44 text-xs"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <RoleBadge role={m.role} />
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-500">{formatDate(m.joinedAt)}</td>
                  {isAdmin && (
                    <td className="py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeMutation.mutate(m.id)}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Invitations */}
      {isAdmin && invitationsQuery.data && invitationsQuery.data.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-slate-600" />
              Invitations
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {invitationsQuery.data.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    {inv.email === '*' ? 'Shareable Invitation Link' : inv.email}
                  </div>
                  <div className="text-xs text-slate-500">
                    Role: {inv.role.replace(/_/g, ' ')} · Status: {inv.status} · Expires{' '}
                    {formatDate(inv.expiresAt)}
                  </div>
                </div>
                {inv.status === 'PENDING' && (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => copyLink(inv.token, inv.id)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedId === inv.id ? 'Copied!' : 'Copy Link'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => revokeMutation.mutate(inv.id)}
                      className="text-red-600"
                    >
                      Revoke
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
