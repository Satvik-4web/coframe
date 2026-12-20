import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useRealtimeState } from './hooks/useRealtimeState';
import { TopBar } from './components/layout/TopBar';
import { Sidebar, NavigationTab } from './components/layout/Sidebar';
import { RightCollaborationPanel } from './components/layout/RightCollaborationPanel';
import { ObserverSummaryBanner } from './components/layout/ObserverSummaryBanner';
import { IdentityPicker } from './components/identity/IdentityPicker';
import { WorkspaceView } from './components/workspace/WorkspaceView';
import { DemoGuide } from './components/demo-stepper/DemoGuide';
import { LandingPage } from './components/saas/LandingPage';
import { AuthPage, AuthMode } from './components/saas/AuthPage';
import { OnboardingFlow } from './components/saas/OnboardingFlow';
import { InviteAcceptView } from './components/saas/InviteAcceptView';
import { ProjectDashboard } from './components/saas/ProjectDashboard';
import { TeamSettingsView } from './components/saas/TeamSettingsView';
import { AccountSettingsView } from './components/saas/AccountSettingsView';
import { ArtifactsManagerView } from './components/saas/ArtifactsManagerView';
import {
  fetchMe,
  fetchProjects,
  fetchRuntimeConfig,
  resetDemo,
  restartAgent,
} from './lib/api';
import {
  configureSupabaseAuth,
  getStoredSession,
  parseOAuthCallbackFromUrl,
  signOutAuth,
  subscribeAuthSession,
} from './lib/supabaseAuth';
import {
  ProjectInfo,
  RuntimeConfig,
  TeamInvitation,
  TeamSummary,
  UserProfile,
} from './types';

const LedgerFlowCanvas = lazy(() => import('./components/prototype/LedgerFlowCanvas').then((m) => ({ default: m.LedgerFlowCanvas })));
const ProposalList = lazy(() => import('./components/proposals/ProposalList').then((m) => ({ default: m.ProposalList })));
const AITeamView = lazy(() => import('./components/agents/AITeamView').then((m) => ({ default: m.AITeamView })));
const ActivityHistoryView = lazy(() => import('./components/activity/ActivityHistoryView').then((m) => ({ default: m.ActivityHistoryView })));
const ContextInspector = lazy(() => import('./components/context-inspector/ContextInspector').then((m) => ({ default: m.ContextInspector })));
const GitHubDashboard = lazy(() => import('./components/github/GitHubDashboard').then((m) => ({ default: m.GitHubDashboard })));
const GovernanceDashboard = lazy(() => import('./components/governance/GovernanceDashboard').then((m) => ({ default: m.GovernanceDashboard })));
const SharedCreationShelf = lazy(() => import('./components/resources/SharedCreationShelf').then((m) => ({ default: m.SharedCreationShelf })));
const WorkspaceChatView = lazy(() => import('./components/chat/WorkspaceChatView').then((m) => ({ default: m.WorkspaceChatView })));

const DEFAULT_CONFIG: RuntimeConfig = {
  mode: 'demo',
  demo_enabled: true,
  supabase_configured: false,
  supabase_url: '',
  supabase_anon_key: '',
  ai_provider: 'gemini',
  ai_configured: false,
};

function readInviteTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const qsToken = params.get('invite');
  if (qsToken) return qsToken;
  const match = window.location.pathname.match(/^\/invite\/([^/]+)/);
  return match ? match[1] : null;
}

export function App() {
  const [config, setConfig] = useState<RuntimeConfig>(DEFAULT_CONFIG);
  const [configLoaded, setConfigLoaded] = useState(false);

  const [inviteToken, setInviteToken] = useState<string | null>(() => readInviteTokenFromUrl());
  const [inviteTeamHint, setInviteTeamHint] = useState<string | null>(null);

  // Auth & multi-tenant state
  const [authView, setAuthView] = useState<'landing' | AuthMode>('landing');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => Boolean(getStoredSession()));
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<TeamInvitation[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(() => localStorage.getItem('coframe_active_team_id'));
  const [teamProjects, setTeamProjects] = useState<ProjectInfo[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => {
    const saved = localStorage.getItem('coframe_active_project_id');
    return saved || null;
  });
  const [forceOnboarding, setForceOnboarding] = useState(false);
  const [saasLoading, setSaasLoading] = useState(false);
  const [saasError, setSaasError] = useState<string | null>(null);

  // Explicit Local Demo Mode flag (never active when signed in or when demo_enabled=false)
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => localStorage.getItem('coframe_demo_mode') === '1');

  const activeTeam = teams.find((t) => t.id === activeTeamId) || null;
  const effectiveProjectId = isDemoMode ? 'demo-ledgerflow' : activeProjectId;

  const {
    identity,
    selectIdentity,
    state,
    loading,
    error,
    isConnected,
    refresh,
  } = useRealtimeState({
    projectId: isDemoMode || isAuthenticated ? effectiveProjectId : null,
    demoMode: isDemoMode,
    userId: !isDemoMode && profile ? profile.id : null,
  });

  const [currentTab, setCurrentTab] = useState<NavigationTab>(() => {
    if (localStorage.getItem('coframe_demo_mode') === '1') return 'overview';
    return localStorage.getItem('coframe_active_project_id') ? 'overview' : 'dashboard';
  });
  const [isResetting, setIsResetting] = useState(false);
  const [restartingAgent, setRestartingAgent] = useState<string | null>(null);
  const [demoStep, setDemoStep] = useState(1);
  const [isDemoGuideOpen, setIsDemoGuideOpen] = useState(false);
  const [isCollaboratorsPanelOpen, setIsCollaboratorsPanelOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Boot runtime config & OAuth callback parsing
  useEffect(() => {
    parseOAuthCallbackFromUrl();
    setIsAuthenticated(Boolean(getStoredSession()));

    fetchRuntimeConfig()
      .then((cfg) => {
        setConfig(cfg);
        configureSupabaseAuth(cfg.supabase_url, cfg.supabase_anon_key);
        if (!cfg.demo_enabled) {
          localStorage.removeItem('coframe_demo_mode');
          setIsDemoMode(false);
        }
      })
      .catch(() => {
        // Fallback default config when offline
      })
      .finally(() => setConfigLoaded(true));

    return subscribeAuthSession((sess) => {
      setIsAuthenticated(Boolean(sess));
      if (sess) {
        localStorage.setItem('coframe_demo_mode', '0');
        setIsDemoMode(false);
      }
    });
  }, []);

  const loadSaasAccountContext = useCallback(async (preferredTeamId?: string, preferredProjectId?: string) => {
    if (!getStoredSession()) return;
    setSaasLoading(true);
    setSaasError(null);
    try {
      const me = await fetchMe();
      setProfile(me.profile);
      setTeams(me.teams || []);
      setPendingInvitations(me.pending_invitations || []);
      localStorage.setItem('coframe_user_display_name', me.profile.display_name || me.profile.full_name || me.profile.email);
      localStorage.setItem('coframe_demo_mode', '0');

      const nextTeams = me.teams || [];
      if (nextTeams.length === 0) {
        setActiveTeamId(null);
        setTeamProjects([]);
        setActiveProjectId(null);
        localStorage.removeItem('coframe_active_team_id');
        localStorage.removeItem('coframe_active_project_id');
        return;
      }

      const chosenTeam =
        nextTeams.find((t) => t.id === (preferredTeamId || activeTeamId)) || nextTeams[0];
      setActiveTeamId(chosenTeam.id);
      localStorage.setItem('coframe_active_team_id', chosenTeam.id);
      localStorage.setItem('coframe_user_role', chosenTeam.role);

      const projRes = await fetchProjects(chosenTeam.id);
      const projList = projRes.projects || [];
      setTeamProjects(projList);

      const targetProjId = preferredProjectId || activeProjectId;
      const matchedProj = projList.find((p) => p.id === targetProjId);
      if (matchedProj) {
        setActiveProjectId(matchedProj.id);
        localStorage.setItem('coframe_active_project_id', matchedProj.id);
      } else {
        setActiveProjectId(null);
        localStorage.removeItem('coframe_active_project_id');
        setCurrentTab('dashboard');
      }
    } catch (err: any) {
      setSaasError(err?.message || 'Failed to load account context');
    } finally {
      setSaasLoading(false);
    }
  }, [activeTeamId, activeProjectId]);

  useEffect(() => {
    if (isAuthenticated && !isDemoMode) {
      loadSaasAccountContext();
    }
  }, [isAuthenticated, isDemoMode]);

  // Global keyboard shortcuts inside workspace
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey) {
        const tabs: NavigationTab[] = ['chat', 'overview', 'preview', 'proposals', 'agents', 'activity', 'context'];
        const num = parseInt(e.key, 10);
        if (num >= 1 && num <= tabs.length) {
          e.preventDefault();
          setCurrentTab(tabs[num - 1]);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleEnterDemo = () => {
    if (!config.demo_enabled) return;
    localStorage.setItem('coframe_demo_mode', '1');
    localStorage.setItem('coframe_active_project_id', 'demo-ledgerflow');
    setIsDemoMode(true);
    setCurrentTab('overview');
  };

  const handleExitDemo = () => {
    localStorage.removeItem('coframe_demo_mode');
    localStorage.removeItem('coframe_identity');
    localStorage.removeItem('coframe_session');
    localStorage.removeItem('coframe_active_project_id');
    selectIdentity(null);
    setIsDemoMode(false);
    setAuthView('landing');
  };

  const handleSignOut = async () => {
    await signOutAuth();
    setProfile(null);
    setTeams([]);
    setTeamProjects([]);
    setActiveTeamId(null);
    setActiveProjectId(null);
    localStorage.removeItem('coframe_active_team_id');
    localStorage.removeItem('coframe_active_project_id');
    localStorage.removeItem('coframe_user_role');
    localStorage.removeItem('coframe_user_display_name');
    setAuthView('landing');
  };

  const handleSelectTeam = async (teamId: string) => {
    const t = teams.find((x) => x.id === teamId);
    if (!t) return;
    setActiveTeamId(teamId);
    localStorage.setItem('coframe_active_team_id', teamId);
    localStorage.setItem('coframe_user_role', t.role);
    setActiveProjectId(null);
    localStorage.removeItem('coframe_active_project_id');
    const projRes = await fetchProjects(teamId);
    setTeamProjects(projRes.projects || []);
    setCurrentTab('dashboard');
  };

  const handleOpenProject = (proj: ProjectInfo) => {
    setActiveProjectId(proj.id);
    localStorage.setItem('coframe_active_project_id', proj.id);
    if (activeTeam) {
      localStorage.setItem('coframe_user_role', activeTeam.role);
    }
    setCurrentTab('overview');
  };

  const handleReset = async () => {
    if (!isDemoMode) return;
    if (!window.confirm('Reset workspace to clean LedgerFlow baseline?')) return;
    setIsResetting(true);
    try {
      await resetDemo();
      await refresh();
      setDemoStep(1);
    } catch (err) {
      console.error('Reset failed:', err);
    } finally {
      setIsResetting(false);
    }
  };

  const handleSwitchIdentity = () => {
    if (!isDemoMode) return;
    const next = identity === 'alex' ? 'maya' : 'alex';
    selectIdentity(next);
  };

  const handleRestartAgent = async (agentId: string) => {
    if (!effectiveProjectId) return;
    setRestartingAgent(agentId);
    try {
      await restartAgent(effectiveProjectId, agentId);
      await refresh();
    } catch (err) {
      console.error('Restart failed:', err);
    } finally {
      setRestartingAgent(null);
    }
  };

  // Clear invite param cleanly once handled
  const clearInviteParam = () => {
    setInviteToken(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    window.history.replaceState(null, '', url.pathname + url.search);
  };

  if (!configLoaded) {
    return (
      <div className="min-h-screen bg-[#070B14] flex items-center justify-center text-slate-300">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium">Starting COFRAME...</p>
        </div>
      </div>
    );
  }

  // 1. Direct Invitation Link Flow
  if (inviteToken) {
    return (
      <InviteAcceptView
        token={inviteToken}
        isAuthenticated={isAuthenticated}
        onRequireAuth={(tName) => {
          setInviteTeamHint(tName || null);
          setInviteToken(null);
          setAuthView('signup');
        }}
        onAccepted={async (teamId) => {
          clearInviteParam();
          await loadSaasAccountContext(teamId);
          setCurrentTab('dashboard');
        }}
        onDismiss={() => {
          clearInviteParam();
        }}
      />
    );
  }

  // 2. Unauthenticated Visitors (unless Local Demo Mode explicitly activated)
  if (!isAuthenticated && !isDemoMode) {
    if (authView === 'landing') {
      return (
        <LandingPage
          config={config}
          onGetStarted={() => setAuthView('signup')}
          onSignIn={() => setAuthView('login')}
          onEnterDemo={config.demo_enabled ? handleEnterDemo : undefined}
        />
      );
    }
    return (
      <AuthPage
        config={config}
        initialMode={authView}
        invitePendingTeam={inviteTeamHint}
        onBackToLanding={() => setAuthView('landing')}
        onAuthenticated={async () => {
          setIsAuthenticated(true);
          const urlToken = readInviteTokenFromUrl();
          if (urlToken) setInviteToken(urlToken);
          await loadSaasAccountContext();
        }}
      />
    );
  }

  // 3. Authenticated User Loading Profile / Onboarding
  if (isAuthenticated && !isDemoMode) {
    if (saasLoading && !profile) {
      return (
        <div className="min-h-screen bg-[#070B14] flex items-center justify-center text-slate-300">
          <div className="flex flex-col items-center space-y-3">
            <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium">Loading your workspaces...</p>
          </div>
        </div>
      );
    }

    if (saasError && !profile) {
      return (
        <div className="min-h-screen bg-[#070B14] flex items-center justify-center text-slate-100 p-4">
          <div className="max-w-md rounded-2xl border border-slate-800 bg-[#0D1322] p-6 space-y-4">
            <h2 className="text-base font-bold text-rose-300">Session unavailable</h2>
            <p className="text-xs text-slate-300">{saasError}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => loadSaasAccountContext()}
                className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (profile && (teams.length === 0 || forceOnboarding)) {
      return (
        <OnboardingFlow
          profile={profile}
          pendingInvitations={pendingInvitations}
          onRefreshMe={() => loadSaasAccountContext()}
          onCompleted={async (teamId, createdProjectId) => {
            setForceOnboarding(false);
            await loadSaasAccountContext(teamId, createdProjectId);
            setCurrentTab(createdProjectId ? 'overview' : 'dashboard');
          }}
        />
      );
    }
  }

  // 4. Local Demo Mode identity gate
  if (isDemoMode && !identity) {
    return <IdentityPicker onSelect={selectIdentity} />;
  }

  // 5. Active project loading/error inside Workspace tab
  const needsProjectState =
    isDemoMode || !['dashboard', 'team', 'account'].includes(currentTab);

  if (needsProjectState && effectiveProjectId && loading && !state) {
    return (
      <div className="min-h-screen bg-[#070B14] flex items-center justify-center text-slate-300">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium">Connecting to workspace...</p>
        </div>
      </div>
    );
  }

  const proposals = state?.proposals || [];
  const pendingProposalsCount = proposals.filter((p) => p.status === 'pending_review').length;
  const conflictedProposalsCount = proposals.filter(
    (p) => p.status === 'conflict' || Boolean(p.is_conflicted)
  ).length;
  const pendingApprovalsCount = (state?.approvals || []).filter((a) => a.status === 'pending').length;

  const isLedgerFlowExperience =
    isDemoMode ||
    state?.project?.template_key === 'ledgerflow' ||
    state?.project?.id === 'demo-ledgerflow';

  const canEditActiveProject = !activeTeam || activeTeam.role !== 'viewer';

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#ECEFF4] text-[#172033]">
      {/* Mobile Sidebar Drawer Backdrop */}
      {isMobileSidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={(tab) => {
          setCurrentTab(tab);
          setIsMobileSidebarOpen(false);
        }}
        pendingProposalsCount={pendingProposalsCount}
        conflictedProposalsCount={conflictedProposalsCount}
        pendingApprovalsCount={pendingApprovalsCount}
        identity={identity}
        isMobileOpen={isMobileSidebarOpen}
        project={state?.project || null}
        activeTeam={activeTeam}
        isDemoMode={isDemoMode}
      />

      {/* Center Column */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <TopBar
          project={state?.project}
          activeTeam={activeTeam}
          identity={identity}
          onlineMembers={state?.online_members || []}
          isConnected={isConnected}
          onResetDemo={handleReset}
          onSwitchIdentity={handleSwitchIdentity}
          isResetting={isResetting}
          onToggleDemoGuide={isDemoMode ? () => setIsDemoGuideOpen(!isDemoGuideOpen) : undefined}
          isDemoGuideOpen={isDemoGuideOpen}
          onToggleCollaboratorsPanel={() => setIsCollaboratorsPanelOpen(!isCollaboratorsPanelOpen)}
          isCollaboratorsPanelOpen={isCollaboratorsPanelOpen}
          isCleanBaseline={state?.is_clean_baseline}
          onRefresh={refresh}
          onToggleNavigation={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
          isDemoMode={isDemoMode}
          onOpenDashboard={() => setCurrentTab('dashboard')}
          onSignOut={isDemoMode ? handleExitDemo : handleSignOut}
        />

        {state?.observer_summary && currentTab !== 'overview' && currentTab !== 'workspace' && currentTab !== 'dashboard' && (
          <ObserverSummaryBanner summary={state.observer_summary} />
        )}

        <main className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-6 relative">
          {error && needsProjectState && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center justify-between">
              <span>{error}</span>
              <button type="button" onClick={refresh} className="font-bold underline cursor-pointer">
                Retry
              </button>
            </div>
          )}

          <Suspense
            fallback={
              <div className="flex items-center justify-center p-12">
                <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
              </div>
            }
          >
            {/* SaaS Dashboard */}
            {currentTab === 'dashboard' && !isDemoMode && (
              <div className="rounded-3xl bg-[#070B14] p-5 sm:p-8 shadow-xl">
                <ProjectDashboard
                  teams={teams}
                  activeTeam={activeTeam}
                  projects={teamProjects}
                  pendingInvitations={pendingInvitations}
                  onSelectTeam={handleSelectTeam}
                  onOpenProject={handleOpenProject}
                  onOpenTeamSettings={() => setCurrentTab('team')}
                  onStartNewTeam={() => setForceOnboarding(true)}
                  onRefreshDashboard={() => loadSaasAccountContext(activeTeam?.id, activeProjectId || undefined)}
                />
              </div>
            )}

            {/* Team Settings & Invitations */}
            {currentTab === 'team' && !isDemoMode && activeTeam && profile && (
              <div className="rounded-3xl bg-[#070B14] p-5 sm:p-8 shadow-xl">
                <TeamSettingsView
                  teamId={activeTeam.id}
                  currentUserId={profile.id}
                  onTeamUpdated={() => loadSaasAccountContext(activeTeam.id, activeProjectId || undefined)}
                />
              </div>
            )}

            {/* Account Settings */}
            {currentTab === 'account' && !isDemoMode && profile && (
              <div className="rounded-3xl bg-[#070B14] p-5 sm:p-8 shadow-xl">
                <AccountSettingsView
                  profile={profile}
                  onProfileUpdated={() => loadSaasAccountContext(activeTeam?.id, activeProjectId || undefined)}
                  onSignOut={handleSignOut}
                />
              </div>
            )}

            {/* Versioned Artifacts Manager */}
            {currentTab === 'artifacts' && state?.project && (
              <div className="rounded-3xl bg-[#070B14] p-5 sm:p-8 shadow-xl">
                <ArtifactsManagerView
                  project={state.project}
                  canEdit={canEditActiveProject}
                  onRefreshProject={refresh}
                />
              </div>
            )}

            {/* Workspace Chat */}
            {currentTab === 'chat' && state && (
              <WorkspaceChatView
                projectId={state.project.id}
                identity={identity}
                onNavigateTab={(tab) => setCurrentTab(tab)}
                proposals={state.proposals}
                onRefresh={refresh}
              />
            )}

            {/* Demo Guide (Demo Mode only) */}
            {isDemoMode && (
              <DemoGuide
                currentStep={demoStep}
                onSetStep={setDemoStep}
                identity={identity}
                proposals={proposals}
                onRefresh={refresh}
                onNavigateTab={setCurrentTab}
                isOpen={isDemoGuideOpen}
                onClose={() => setIsDemoGuideOpen(false)}
              />
            )}

            {/* Project Overview */}
            {(currentTab === 'overview' || currentTab === 'workspace') && state && (
              <WorkspaceView
                state={state}
                identity={identity}
                onRefresh={refresh}
                onNavigateTab={setCurrentTab}
              />
            )}

            {/* Prototype / Artifact Preview */}
            {(currentTab === 'preview' || currentTab === 'canvas') && state && (
              isLedgerFlowExperience ? (
                <LedgerFlowCanvas
                  sections={state.sections}
                  requirements={state.requirements}
                  artifactVersion={state.project.artifact_version}
                  identity={identity}
                  onRefresh={refresh}
                />
              ) : (
                <div className="rounded-3xl bg-[#070B14] p-5 sm:p-8 shadow-xl">
                  <ArtifactsManagerView
                    project={state.project}
                    canEdit={canEditActiveProject}
                    onRefreshProject={refresh}
                  />
                </div>
              )
            )}

            {/* Proposals */}
            {currentTab === 'proposals' && state && (
              <ProposalList
                proposals={state.proposals}
                sections={state.sections}
                identity={identity}
                onRefresh={refresh}
              />
            )}

            {/* AI Team & Configuration */}
            {currentTab === 'agents' && state && (
              <AITeamView
                agentRuns={state.agent_runs}
                delegations={state.delegations || []}
                identity={identity}
                onRefresh={refresh}
                onNavigateTab={setCurrentTab}
              />
            )}

            {/* Activity History */}
            {currentTab === 'activity' && state && (
              <ActivityHistoryView events={state.events || []} />
            )}

            {/* Context Inspector */}
            {currentTab === 'context' && state && (
              <ContextInspector
                agentRuns={state.agent_runs}
                identity={identity}
                onRefresh={refresh}
                onNavigateTab={setCurrentTab}
              />
            )}

            {/* Shared Resources */}
            {currentTab === 'resources' && state && (
              <SharedCreationShelf
                initialResources={state.resources || []}
                identity={identity}
                onRefreshProject={refresh}
              />
            )}

            {/* Governance Dashboard */}
            {currentTab === 'governance' && state && (
              <GovernanceDashboard
                approvals={state.approvals || []}
                delegations={state.delegations || []}
                identity={identity}
                onRefresh={refresh}
              />
            )}

            {/* GitHub Dashboard */}
            {currentTab === 'github' && state && (
              <GitHubDashboard
                proposals={state.proposals}
                onRefreshProject={refresh}
              />
            )}

            {/* Empty Project Selection Prompt inside Workspace tabs */}
            {!isDemoMode && !effectiveProjectId && !['dashboard', 'team', 'account'].includes(currentTab) && (
              <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-[#0D1322] p-8 text-center text-slate-200 space-y-4">
                <h2 className="text-base font-bold text-white">No project selected</h2>
                <p className="text-xs text-slate-400">
                  Choose or create a project from your team dashboard to open this view.
                </p>
                <button
                  type="button"
                  onClick={() => setCurrentTab('dashboard')}
                  className="rounded-xl bg-cyan-400 px-5 py-2.5 text-xs font-bold text-slate-950 cursor-pointer"
                >
                  Open Projects Dashboard
                </button>
              </div>
            )}
          </Suspense>
        </main>

        {/* Right Collapsible Collaboration Panel */}
        {isCollaboratorsPanelOpen && (
          <button
            type="button"
            aria-label="Close collaborators"
            className="fixed inset-0 z-40 bg-slate-950/40 md:hidden"
            onClick={() => setIsCollaboratorsPanelOpen(false)}
          />
        )}
        <RightCollaborationPanel
          agentRuns={state?.agent_runs || []}
          onlineMembers={state?.online_members || []}
          identity={identity}
          onRestartAgent={handleRestartAgent}
          onNavigateTab={(tab) => {
            setCurrentTab(tab);
            setIsCollaboratorsPanelOpen(false);
          }}
          isOpen={isCollaboratorsPanelOpen}
          onClose={() => setIsCollaboratorsPanelOpen(false)}
          restartingAgent={restartingAgent}
        />
      </div>
    </div>
  );
}

export default App;
