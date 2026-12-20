import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Building2,
  Check,
  ChevronDown,
  ClipboardCheck,
  FolderKanban,
  GitBranch,
  Kanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Plug,
  Plus,
  Search,
  Settings,
  Sparkles,
  TableProperties,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useProjectSocket } from '@/hooks/useSocket';
import { cn, extractErrorMessage, formatDateTime, getInitials } from '@/lib/utils';
import { authApi, notificationsApi, orgApi, projectsApi } from '@/services/endpoints';
import { useAuthStore } from '@/stores/auth.store';

export function AppLayout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const params = useParams<{ projectId?: string }>();

  const {
    user,
    refreshToken,
    activeOrganizationId,
    activeProjectId,
    setActiveOrganizationId,
    setActiveProjectId,
    clearSession,
  } = useAuthStore();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [orgDesc, setOrgDesc] = useState('');
  const [orgError, setOrgError] = useState('');

  // Sync route projectId to activeProjectId
  useEffect(() => {
    if (params.projectId && params.projectId !== activeProjectId) {
      setActiveProjectId(params.projectId);
    }
  }, [params.projectId, activeProjectId, setActiveProjectId]);

  const orgsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: orgApi.list,
  });

  // Auto-select first organization if none selected or stale
  useEffect(() => {
    const orgs = orgsQuery.data;
    if (!orgs || orgs.length === 0) return;
    const exists = orgs.some((o) => o.id === activeOrganizationId);
    if (!activeOrganizationId || !exists) {
      setActiveOrganizationId(orgs[0].id);
    }
  }, [orgsQuery.data, activeOrganizationId, setActiveOrganizationId]);

  const projectsQuery = useQuery({
    queryKey: ['projects', activeOrganizationId],
    queryFn: () => projectsApi.list(activeOrganizationId!, { pageSize: 50 }),
    enabled: !!activeOrganizationId,
  });

  useEffect(() => {
    const projects = projectsQuery.data?.items;
    if (!projects || projects.length === 0) return;
    if (!activeProjectId || !projects.some((p) => p.id === activeProjectId)) {
      setActiveProjectId(projects[0].id);
    }
  }, [projectsQuery.data, activeProjectId, setActiveProjectId]);

  const notifQuery = useQuery({
    queryKey: ['notifications', activeOrganizationId],
    queryFn: () => notificationsApi.list({ organizationId: activeOrganizationId ?? undefined }),
    enabled: !!user,
    refetchInterval: 30000,
  });

  const searchResultsQuery = useQuery({
    queryKey: ['global-search', activeOrganizationId, searchQuery],
    queryFn: () => orgApi.search(activeOrganizationId!, searchQuery),
    enabled: !!activeOrganizationId && searchQuery.trim().length >= 2,
  });

  // Real-time Socket.IO connection for active project + notifications
  const { onlineUsers } = useProjectSocket(params.projectId ?? activeProjectId);

  const createOrgMutation = useMutation({
    mutationFn: orgApi.create,
    onSuccess: (org) => {
      queryClient.invalidateQueries({ queryKey: ['organizations'] });
      setActiveOrganizationId(org.id);
      setCreateOrgOpen(false);
      setOrgName('');
      setOrgDesc('');
      setOrgError('');
      navigate('/dashboard');
    },
    onError: (err) => setOrgError(extractErrorMessage(err, 'Failed to create organization')),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(activeOrganizationId ?? undefined),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const handleLogout = async () => {
    try {
      await authApi.logout(refreshToken);
    } catch {
      // Ignore network errors on logout
    } finally {
      clearSession();
      queryClient.clear();
      navigate('/login');
    }
  };

  const activeOrg = orgsQuery.data?.find((o) => o.id === activeOrganizationId);
  const currentProjectId = params.projectId ?? activeProjectId;
  const unreadCount = notifQuery.data?.unreadCount ?? 0;

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
      isActive
        ? 'bg-slate-900 text-white'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
    );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 text-xs font-bold text-white">
              OS
            </div>
            <div>
              <div className="text-sm font-semibold leading-none text-slate-900">AI Team OS</div>
              <div className="mt-0.5 text-[11px] text-slate-500">Workspace MVP</div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
          <div>
            <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Workspace
            </div>
            <div className="space-y-1">
              <NavLink to="/dashboard" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <LayoutDashboard className="h-4 w-4" />
                Dashboard
              </NavLink>
              <NavLink to="/projects" end className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <FolderKanban className="h-4 w-4" />
                Projects
              </NavLink>
              <NavLink to="/team" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <Users className="h-4 w-4" />
                Team Members
              </NavLink>
              <NavLink to="/approvals" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <ClipboardCheck className="h-4 w-4" />
                Approvals
              </NavLink>
              <NavLink to="/analytics" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <BarChart3 className="h-4 w-4" />
                Analytics &amp; Audit
              </NavLink>
              <NavLink to="/integrations" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <Plug className="h-4 w-4" />
                Integrations
              </NavLink>
              <NavLink to="/notifications" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <Bell className="h-4 w-4" />
                <span className="flex-1">Notifications</span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {unreadCount}
                  </span>
                )}
              </NavLink>
              <NavLink to="/settings/organization" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <Settings className="h-4 w-4" />
                Organization Settings
              </NavLink>
            </div>
          </div>

          {currentProjectId && (
            <div>
              <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Active Project
              </div>
              <div className="space-y-1">
                <NavLink
                  to={`/projects/${currentProjectId}`}
                  end
                  className={navLinkClass}
                  onClick={() => setSidebarOpen(false)}
                >
                  <Building2 className="h-4 w-4" />
                  Project Overview
                </NavLink>
                <NavLink
                  to={`/projects/${currentProjectId}/board`}
                  className={navLinkClass}
                  onClick={() => setSidebarOpen(false)}
                >
                  <Kanban className="h-4 w-4" />
                  Kanban Board
                </NavLink>
                <NavLink
                  to={`/projects/${currentProjectId}/tasks`}
                  className={navLinkClass}
                  onClick={() => setSidebarOpen(false)}
                >
                  <TableProperties className="h-4 w-4" />
                  Task Table
                </NavLink>
                <NavLink
                  to={`/projects/${currentProjectId}/dependencies`}
                  className={navLinkClass}
                  onClick={() => setSidebarOpen(false)}
                >
                  <GitBranch className="h-4 w-4" />
                  Dependency Graph
                </NavLink>
                <NavLink
                  to={`/projects/${currentProjectId}/activity`}
                  className={navLinkClass}
                  onClick={() => setSidebarOpen(false)}
                >
                  <Activity className="h-4 w-4" />
                  Project Activity
                </NavLink>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              AI Workspace
            </div>
            <div className="space-y-1">
              <NavLink to="/ai/planner" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <Sparkles className="h-4 w-4" />
                AI Project Planner
              </NavLink>
              <NavLink to="/ai/assistant" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <Bot className="h-4 w-4" />
                AI Assistant
              </NavLink>
            </div>
          </div>
        </nav>

        {onlineUsers.length > 0 && (
          <div className="border-t border-slate-200 px-4 py-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Online in project
              </span>
              <span className="font-medium text-slate-700">{onlineUsers.length}</span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Organization Switcher */}
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Organization switcher"
                value={activeOrganizationId ?? ''}
                onChange={(e) => {
                  setActiveOrganizationId(e.target.value || null);
                  navigate('/dashboard');
                }}
                className="h-8 max-w-[180px] rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {(orgsQuery.data ?? []).map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                title="Create Organization"
                onClick={() => setCreateOrgOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>

            {/* Project Switcher */}
            {projectsQuery.data && projectsQuery.data.items.length > 0 && (
              <div className="hidden items-center gap-1.5 sm:flex">
                <span className="text-slate-300">/</span>
                <select
                  aria-label="Project switcher"
                  value={currentProjectId ?? ''}
                  onChange={(e) => {
                    const pid = e.target.value;
                    if (pid) {
                      setActiveProjectId(pid);
                      navigate(`/projects/${pid}`);
                    }
                  }}
                  className="h-8 max-w-[200px] rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Select project...</option>
                  {projectsQuery.data.items.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Global Search & Actions */}
          <div className="flex items-center gap-2">
            <div className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
              <Input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                placeholder="Search projects, tasks, people..."
                className="h-8 w-64 pl-8 text-xs"
              />
              {searchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute right-0 mt-1.5 w-80 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                  <div className="flex items-center justify-between px-2 pb-1 text-[11px] font-semibold uppercase text-slate-400">
                    <span>Search Results</span>
                    <button
                      type="button"
                      onClick={() => setSearchOpen(false)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      Close
                    </button>
                  </div>
                  {searchResultsQuery.isLoading && (
                    <div className="px-2 py-3 text-xs text-slate-500">Searching...</div>
                  )}
                  {searchResultsQuery.data && (
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {searchResultsQuery.data.projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                            navigate(`/projects/${p.id}`);
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-slate-100"
                        >
                          <span className="font-medium text-slate-800">{p.name}</span>
                          <span className="text-[10px] text-slate-400">Project</span>
                        </button>
                      ))}
                      {searchResultsQuery.data.tasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                            navigate(`/projects/${t.projectId}/tasks/${t.id}`);
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-slate-100"
                        >
                          <span className="truncate font-medium text-slate-800">{t.title}</span>
                          <span className="ml-2 shrink-0 text-[10px] text-slate-400">
                            {t.project.name}
                          </span>
                        </button>
                      ))}
                      {searchResultsQuery.data.projects.length === 0 &&
                        searchResultsQuery.data.tasks.length === 0 &&
                        searchResultsQuery.data.members.length === 0 && (
                          <div className="px-2 py-3 text-xs text-slate-500">No matches found.</div>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Notification Center */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative rounded-md p-2 text-slate-600 hover:bg-slate-100"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-80 rounded-lg border border-slate-200 bg-white shadow-lg">
                  <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
                    <span className="text-xs font-semibold text-slate-900">Notifications</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => markAllReadMutation.mutate()}
                        className="flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700"
                      >
                        <Check className="h-3 w-3" />
                        Mark all read
                      </button>
                    </div>
                  </div>
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                    {(notifQuery.data?.items ?? []).slice(0, 6).map((n) => (
                      <div
                        key={n.id}
                        onClick={() => {
                          setNotifOpen(false);
                          if (n.projectId && n.entityType === 'TASK' && n.entityId) {
                            navigate(`/projects/${n.projectId}/tasks/${n.entityId}`);
                          } else {
                            navigate('/notifications');
                          }
                        }}
                        className={cn(
                          'cursor-pointer px-3 py-2.5 hover:bg-slate-50',
                          !n.isRead && 'bg-blue-50/40',
                        )}
                      >
                        <div className="text-xs font-medium text-slate-900">{n.title}</div>
                        <div className="mt-0.5 text-[11px] text-slate-600">{n.message}</div>
                        <div className="mt-1 text-[10px] text-slate-400">
                          {formatDateTime(n.createdAt)}
                        </div>
                      </div>
                    ))}
                    {(notifQuery.data?.items ?? []).length === 0 && (
                      <div className="px-3 py-6 text-center text-xs text-slate-500">
                        You are all caught up.
                      </div>
                    )}
                  </div>
                  <div className="border-t border-slate-200 px-3 py-2 text-center">
                    <Link
                      to="/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      View all notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
                  {getInitials(user?.fullName)}
                </div>
                <span className="hidden text-xs font-medium text-slate-800 sm:inline">
                  {user?.fullName}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-1.5 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                  <div className="border-b border-slate-100 px-3 py-2">
                    <div className="text-xs font-semibold text-slate-900">{user?.fullName}</div>
                    <div className="truncate text-[11px] text-slate-500">{user?.email}</div>
                    {activeOrg && (
                      <div className="mt-1 text-[10px] font-medium uppercase text-blue-600">
                        Role: {activeOrg.role.replace(/_/g, ' ')}
                      </div>
                    )}
                  </div>
                  <Link
                    to="/profile"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <UserIcon className="h-3.5 w-3.5" />
                    User Profile
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 lg:p-6">
          {orgsQuery.data && orgsQuery.data.length === 0 ? (
            <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white p-6 text-center shadow-sm">
              <Building2 className="mx-auto h-10 w-10 text-blue-600" />
              <h2 className="mt-3 text-lg font-semibold text-slate-900">
                Create your first organization
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Organizations isolate your projects, tasks, team members, and AI workspaces.
              </p>
              <Button variant="primary" className="mt-4" onClick={() => setCreateOrgOpen(true)}>
                Create Organization
              </Button>
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>

      {/* Create Organization Dialog */}
      <Dialog
        open={createOrgOpen}
        onClose={() => setCreateOrgOpen(false)}
        title="Create Organization"
        description="Set up a new team workspace."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!orgName.trim()) return;
            createOrgMutation.mutate({ name: orgName.trim(), description: orgDesc.trim() || undefined });
          }}
        >
          {orgError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {orgError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Organization Name
            </label>
            <Input
              required
              minLength={2}
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="e.g. Acme Engineering"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Description
            </label>
            <Textarea
              value={orgDesc}
              onChange={(e) => setOrgDesc(e.target.value)}
              placeholder="What does this team build?"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOrgOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={createOrgMutation.isPending}>
              {createOrgMutation.isPending ? 'Creating...' : 'Create Organization'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
