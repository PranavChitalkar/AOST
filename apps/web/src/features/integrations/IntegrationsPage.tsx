import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Download, ExternalLink, GitPullRequest, Mail, RefreshCw, Trash2 } from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { extractErrorMessage } from '@/lib/utils';
import { integrationsApi, orgApi, projectsApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function IntegrationsPage() {
  const orgId = useAuthStore((s) => s.activeOrganizationId);
  const queryClient = useQueryClient();

  const [ghToken, setGhToken] = useState('');
  const [ghRepo, setGhRepo] = useState('');
  const [ghSecret, setGhSecret] = useState('');
  const [calId, setCalId] = useState('primary');
  const [calToken, setCalToken] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('');
  const [testEmailTo, setTestEmailTo] = useState('');

  const [linkProjectId, setLinkProjectId] = useState('');
  const [linkRepo, setLinkRepo] = useState('');
  const [linkNumber, setLinkNumber] = useState('');
  const [linkType, setLinkType] = useState<'pr' | 'issue'>('pr');
  const [exportProjectId, setExportProjectId] = useState('');

  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const orgsQuery = useQuery({ queryKey: ['organizations'], queryFn: orgApi.list });
  const currentOrg = orgsQuery.data?.find((o) => o.id === orgId);
  const isAdmin = currentOrg?.role === 'OWNER' || currentOrg?.role === 'ADMIN';

  const integrationsQuery = useQuery({
    queryKey: ['integrations', orgId],
    queryFn: () => integrationsApi.list(orgId!),
    enabled: !!orgId,
  });

  const linksQuery = useQuery({
    queryKey: ['github-links', orgId],
    queryFn: () => integrationsApi.listGitHubLinks(orgId!),
    enabled: !!orgId,
  });

  const projectsQuery = useQuery({
    queryKey: ['projects', orgId],
    queryFn: () => projectsApi.list(orgId!, { pageSize: 50 }),
    enabled: !!orgId,
  });

  useEffect(() => {
    const list = integrationsQuery.data?.integrations;
    if (!list) return;
    const gh = list.find((i) => i.type === 'GITHUB');
    const cal = list.find((i) => i.type === 'GOOGLE_CALENDAR');
    const email = list.find((i) => i.type === 'EMAIL');
    if (gh?.config) {
      setGhRepo(gh.config.defaultRepo ?? '');
      setGhToken(gh.config.token ?? '');
    }
    if (cal?.config) {
      setCalId(cal.config.calendarId ?? 'primary');
      setCalToken(cal.config.accessToken ?? '');
    }
    if (email?.config) {
      setSmtpHost(email.config.smtpHost ?? '');
      setSmtpPort(String(email.config.smtpPort ?? '587'));
      setSmtpUser(email.config.smtpUser ?? '');
      setSmtpPass(email.config.smtpPass ?? '');
      setSmtpFrom(email.config.smtpFrom ?? '');
    }
  }, [integrationsQuery.data]);

  useEffect(() => {
    const items = projectsQuery.data?.items;
    if (items && items.length > 0) {
      if (!linkProjectId) setLinkProjectId(items[0].id);
      if (!exportProjectId) setExportProjectId(items[0].id);
    }
  }, [projectsQuery.data, linkProjectId, exportProjectId]);

  const saveConfigMutation = useMutation({
    mutationFn: (payload: { type: string; enabled: boolean; config: Record<string, unknown>; webhookSecret?: string }) =>
      integrationsApi.upsert(orgId!, payload),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['integrations', orgId] });
      setFeedback(`${vars.type.replace(/_/g, ' ')} integration saved.`);
      setErrorMsg('');
    },
    onError: (err) => {
      setFeedback('');
      setErrorMsg(extractErrorMessage(err));
    },
  });

  const testEmailMutation = useMutation({
    mutationFn: () => integrationsApi.testEmail(orgId!, { to: testEmailTo }),
    onSuccess: () => {
      setFeedback(`Test email dispatched to ${testEmailTo}.`);
      setErrorMsg('');
    },
    onError: (err) => {
      setFeedback('');
      setErrorMsg(extractErrorMessage(err));
    },
  });

  const createLinkMutation = useMutation({
    mutationFn: () =>
      integrationsApi.createGitHubLink(orgId!, {
        projectId: linkProjectId,
        repoFullName: linkRepo,
        ...(linkType === 'pr' ? { prNumber: Number(linkNumber) } : { issueNumber: Number(linkNumber) }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['github-links', orgId] });
      setLinkNumber('');
      setFeedback('GitHub link created.');
      setErrorMsg('');
    },
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  const syncLinkMutation = useMutation({
    mutationFn: (linkId: string) => integrationsApi.syncGitHubLink(orgId!, linkId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['github-links', orgId] }),
    onError: (err) => setErrorMsg(extractErrorMessage(err)),
  });

  const removeLinkMutation = useMutation({
    mutationFn: (linkId: string) => integrationsApi.removeGitHubLink(orgId!, linkId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['github-links', orgId] }),
  });

  const handleDownloadIcs = async () => {
    if (!orgId || !exportProjectId) return;
    const ics = await integrationsApi.downloadProjectIcs(orgId, exportProjectId);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `project-${exportProjectId}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!orgId || integrationsQuery.isLoading) return <LoadingState label="Loading integrations..." />;
  if (integrationsQuery.isError || !integrationsQuery.data) {
    return <ErrorState message={extractErrorMessage(integrationsQuery.error)} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">External Integrations</h1>
        <p className="text-sm text-slate-500">
          Connect GitHub repositories, Google Calendar schedules, and SMTP email delivery.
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

      {/* Provider Cards */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* GitHub */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GitPullRequest className="h-4 w-4 text-slate-800" />
              GitHub
            </CardTitle>
            <CardDescription>
              Sync PR/Issue status and receive webhooks at{' '}
              <code className="text-[11px]">/api/integrations/github/webhook/{orgId.slice(0, 8)}…</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Default Repo</label>
              <Input
                value={ghRepo}
                disabled={!isAdmin}
                onChange={(e) => setGhRepo(e.target.value)}
                placeholder="owner/repository"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Personal Access Token</label>
              <Input
                type="password"
                value={ghToken}
                disabled={!isAdmin}
                onChange={(e) => setGhToken(e.target.value)}
                placeholder="ghp_..."
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Webhook Secret</label>
              <Input
                type="password"
                value={ghSecret}
                disabled={!isAdmin}
                onChange={(e) => setGhSecret(e.target.value)}
                placeholder="Optional HMAC secret"
              />
            </div>
            {isAdmin && (
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  saveConfigMutation.mutate({
                    type: 'GITHUB',
                    enabled: true,
                    config: { defaultRepo: ghRepo, token: ghToken },
                    webhookSecret: ghSecret || undefined,
                  })
                }
              >
                Save GitHub Config
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Google Calendar */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-blue-600" />
              Google Calendar
            </CardTitle>
            <CardDescription>
              Export RFC 5545 `.ics` feeds immediately or push task events via Google OAuth token.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Calendar ID</label>
              <Input
                value={calId}
                disabled={!isAdmin}
                onChange={(e) => setCalId(e.target.value)}
                placeholder="primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">OAuth Access Token</label>
              <Input
                type="password"
                value={calToken}
                disabled={!isAdmin}
                onChange={(e) => setCalToken(e.target.value)}
                placeholder="ya29...."
              />
            </div>
            {isAdmin && (
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  saveConfigMutation.mutate({
                    type: 'GOOGLE_CALENDAR',
                    enabled: true,
                    config: { calendarId: calId, accessToken: calToken },
                  })
                }
              >
                Save Calendar Config
              </Button>
            )}

            <div className="border-t border-slate-100 pt-3 space-y-2">
              <div className="text-xs font-medium text-slate-700">Export Project Schedule (.ics)</div>
              <div className="flex gap-2">
                <Select value={exportProjectId} onChange={(e) => setExportProjectId(e.target.value)} className="h-8 text-xs">
                  {(projectsQuery.data?.items ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
                <Button variant="outline" size="sm" onClick={handleDownloadIcs} disabled={!exportProjectId}>
                  <Download className="h-3.5 w-3.5" />
                  .ICS
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Email / SMTP */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-emerald-600" />
                Email / SMTP
              </CardTitle>
              <Badge variant={integrationsQuery.data.emailStatus.configured ? 'emerald' : 'default'}>
                {integrationsQuery.data.emailStatus.configured ? 'Configured' : 'Unconfigured'}
              </Badge>
            </div>
            <CardDescription>Deliver workspace invitations and notifications over SMTP.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <Input
                className="col-span-2"
                value={smtpHost}
                disabled={!isAdmin}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.sendgrid.net"
              />
              <Input
                value={smtpPort}
                disabled={!isAdmin}
                onChange={(e) => setSmtpPort(e.target.value)}
                placeholder="587"
              />
            </div>
            <Input
              value={smtpUser}
              disabled={!isAdmin}
              onChange={(e) => setSmtpUser(e.target.value)}
              placeholder="SMTP Username"
            />
            <Input
              type="password"
              value={smtpPass}
              disabled={!isAdmin}
              onChange={(e) => setSmtpPass(e.target.value)}
              placeholder="SMTP Password / API Key"
            />
            <Input
              value={smtpFrom}
              disabled={!isAdmin}
              onChange={(e) => setSmtpFrom(e.target.value)}
              placeholder="AI Team OS <no-reply@company.in>"
            />
            {isAdmin && (
              <div className="space-y-2 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    saveConfigMutation.mutate({
                      type: 'EMAIL',
                      enabled: true,
                      config: {
                        smtpHost,
                        smtpPort: Number(smtpPort) || 587,
                        smtpUser,
                        smtpPass,
                        smtpFrom,
                      },
                    })
                  }
                >
                  Save SMTP Config
                </Button>
                <div className="flex gap-2 border-t border-slate-100 pt-2">
                  <Input
                    type="email"
                    value={testEmailTo}
                    onChange={(e) => setTestEmailTo(e.target.value)}
                    placeholder="Test recipient email"
                    className="h-8 text-xs"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!testEmailTo || testEmailMutation.isPending}
                    onClick={() => testEmailMutation.mutate()}
                  >
                    Test
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* GitHub Links Table */}
      <Card>
        <CardHeader>
          <CardTitle>Linked GitHub Issues &amp; Pull Requests</CardTitle>
          <CardDescription>Track external engineering work inside projects and tasks.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="grid gap-3 sm:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!linkProjectId || !linkRepo || !linkNumber) return;
              createLinkMutation.mutate();
            }}
          >
            <Select value={linkProjectId} onChange={(e) => setLinkProjectId(e.target.value)}>
              {(projectsQuery.data?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Input
              value={linkRepo}
              onChange={(e) => setLinkRepo(e.target.value)}
              placeholder="org/repo"
              required
            />
            <Select value={linkType} onChange={(e) => setLinkType(e.target.value as 'pr' | 'issue')}>
              <option value="pr">Pull Request</option>
              <option value="issue">Issue</option>
            </Select>
            <Input
              type="number"
              min="1"
              value={linkNumber}
              onChange={(e) => setLinkNumber(e.target.value)}
              placeholder="# Number"
              required
            />
            <Button type="submit" variant="primary" disabled={createLinkMutation.isPending}>
              Link GitHub Item
            </Button>
          </form>

          <div className="divide-y divide-slate-100">
            {(linksQuery.data ?? []).map((link) => (
              <div key={link.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <a
                    href={link.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                  >
                    {link.title}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <div className="mt-0.5 text-slate-500">
                    {link.repoFullName} · Project: {link.project?.name}
                    {link.task ? ` · Task: ${link.task.title}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={link.externalStatus === 'merged' || link.externalStatus === 'closed' ? 'emerald' : 'blue'}>
                    {link.externalStatus}
                  </Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => syncLinkMutation.mutate(link.id)}
                  >
                    <RefreshCw className="h-3 w-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeLinkMutation.mutate(link.id)}
                    className="text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
            {(linksQuery.data ?? []).length === 0 && (
              <p className="py-4 text-xs text-slate-500">No GitHub issues or pull requests linked yet.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
