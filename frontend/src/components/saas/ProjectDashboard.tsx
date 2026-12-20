import React, { useState } from 'react';
import {
  Plus,
  FolderKanban,
  ArrowRight,
  Users,
  Settings,
  Archive,
  Sparkles,
  Mail,
  CheckCircle2,
} from 'lucide-react';
import { ProjectInfo, TeamInvitation, TeamSummary } from '../../types';
import { acceptInvitation, deleteProject } from '../../lib/api';
import { CreateProjectModal } from './CreateProjectModal';

interface ProjectDashboardProps {
  teams: TeamSummary[];
  activeTeam: TeamSummary | null;
  projects: ProjectInfo[];
  pendingInvitations: TeamInvitation[];
  onSelectTeam: (teamId: string) => void;
  onOpenProject: (project: ProjectInfo) => void;
  onOpenTeamSettings: () => void;
  onStartNewTeam: () => void;
  onRefreshDashboard: () => Promise<void>;
}

export const ProjectDashboard: React.FC<ProjectDashboardProps> = ({
  teams,
  activeTeam,
  projects,
  pendingInvitations,
  onSelectTeam,
  onOpenProject,
  onOpenTeamSettings,
  onStartNewTeam,
  onRefreshDashboard,
}) => {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canManageProjects = activeTeam && ['owner', 'admin', 'member'].includes(activeTeam.role);
  const canArchiveProjects = activeTeam && ['owner', 'admin'].includes(activeTeam.role);

  const handleArchiveProject = async (proj: ProjectInfo) => {
    if (!window.confirm(`Archive project "${proj.name}"? Collaborators will lose active editing access.`)) return;
    setBusyId(proj.id);
    setError(null);
    try {
      await deleteProject(proj.id);
      await onRefreshDashboard();
    } catch (err: any) {
      setError(err?.message || 'Could not archive project');
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptInvite = async (inv: TeamInvitation) => {
    setBusyId(inv.id);
    try {
      const res = await acceptInvitation(inv.token);
      await onRefreshDashboard();
      onSelectTeam(res.team_id);
    } catch (err: any) {
      setError(err?.message || 'Failed to accept invitation');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* Header / Team Switcher */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#0F172A] to-[#0A101D] p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
              <Users className="h-3.5 w-3.5" />
              Team Workspace Dashboard
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <select
                aria-label="Switch team"
                value={activeTeam?.id || ''}
                onChange={(e) => onSelectTeam(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-bold text-white focus:border-cyan-400 focus:outline-none"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.role.toUpperCase()})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onStartNewTeam}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                New Team
              </button>

              <button
                type="button"
                onClick={onOpenTeamSettings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
                Members & Invites
              </button>
            </div>
          </div>

          {activeTeam && canManageProjects && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              New Project
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Pending Invitations Banner */}
      {pendingInvitations.length > 0 && (
        <div className="rounded-2xl border border-cyan-500/30 bg-cyan-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-cyan-100">
            <Mail className="h-4 w-4 text-cyan-400" />
            <span>
              You have <strong>{pendingInvitations.length}</strong> pending team invitation(s):{' '}
              {pendingInvitations.map((i) => i.team_name || i.team_id).join(', ')}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {pendingInvitations.map((inv) => (
              <button
                key={inv.id}
                type="button"
                disabled={busyId === inv.id}
                onClick={() => handleAcceptInvite(inv)}
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Join {inv.team_name || 'Team'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Projects Grid or Empty State */}
      {projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-[#0D1322]/70 p-12 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
            <FolderKanban className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-white">No projects in {activeTeam?.name || 'this team'} yet</h2>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-400">
            Start a custom product project with NOVA and PIXEL, or clone the LedgerFlow sample workspace inside this team.
          </p>
          {canManageProjects && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-5 py-2.5 text-xs font-bold text-slate-950 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Create first project
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <div
              key={p.id}
              className="group rounded-2xl border border-slate-800 bg-[#0D1322] p-5 flex flex-col justify-between transition hover:border-cyan-500/40 shadow-lg"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                    <Sparkles className="h-3 w-3" />
                    {p.template_key === 'ledgerflow' ? 'LedgerFlow Template' : 'Custom Product'}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    ctx:v{p.context_version} · art:v{p.artifact_version}
                  </span>
                </div>

                <h3 className="mt-3 text-base font-bold text-white group-hover:text-cyan-200 transition">
                  {p.name}
                </h3>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
                  {p.description || p.problem_statement || 'Shared human + AI collaboration workspace.'}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between pt-3 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => onOpenProject(p)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500 hover:text-slate-950 cursor-pointer"
                >
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                {canArchiveProjects && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handleArchiveProject(p)}
                    title="Archive project"
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
                  >
                    <Archive className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTeam && (
        <CreateProjectModal
          isOpen={showCreateModal}
          teamId={activeTeam.id}
          teamName={activeTeam.name}
          onClose={() => setShowCreateModal(false)}
          onCreated={async (proj) => {
            await onRefreshDashboard();
            onOpenProject(proj);
          }}
        />
      )}
    </div>
  );
};
