import React, { useState } from 'react';
import {
  Users,
  Rocket,
  CheckCircle2,
  Mail,
  ArrowRight,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { TeamInvitation, UserProfile } from '../../types';
import {
  acceptInvitation,
  createProject,
  createTeam,
  declineInvitation,
  updateMyProfile,
} from '../../lib/api';

interface OnboardingFlowProps {
  profile: UserProfile;
  pendingInvitations: TeamInvitation[];
  onCompleted: (teamId: string, projectId?: string) => void;
  onRefreshMe: () => Promise<void>;
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  profile,
  pendingInvitations,
  onCompleted,
  onRefreshMe,
}) => {
  const [displayName, setDisplayName] = useState(profile.display_name || profile.full_name || '');
  const [jobTitle, setJobTitle] = useState(profile.job_title || 'Product Lead');
  const [teamName, setTeamName] = useState('');
  const [teamDescription, setTeamDescription] = useState('');
  const [createFirstProject, setCreateFirstProject] = useState(true);
  const [projectName, setProjectName] = useState('');
  const [projectProblem, setProjectProblem] = useState('');
  const [projectTemplate, setProjectTemplate] = useState<'blank' | 'ledgerflow'>('blank');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAcceptInvite = async (inv: TeamInvitation) => {
    setLoading(true);
    setError(null);
    try {
      await updateMyProfile({ display_name: displayName.trim() || undefined, job_title: jobTitle.trim() || undefined });
      const res = await acceptInvitation(inv.token);
      await onRefreshMe();
      onCompleted(res.team_id);
    } catch (err: any) {
      setError(err?.message || 'Failed to accept invitation');
    } finally {
      setLoading(false);
    }
  };

  const handleDeclineInvite = async (inv: TeamInvitation) => {
    setLoading(true);
    try {
      await declineInvitation(inv.token);
      await onRefreshMe();
    } catch (err: any) {
      setError(err?.message || 'Failed to decline invitation');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateTeamAndProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) {
      setError('Please enter a team name.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await updateMyProfile({
        full_name: displayName.trim() || profile.full_name,
        display_name: displayName.trim() || profile.display_name,
        job_title: jobTitle.trim(),
      });
      const teamRes = await createTeam({
        name: teamName.trim(),
        description: teamDescription.trim(),
      });
      let createdProjectId: string | undefined;
      if (createFirstProject && (projectName.trim() || projectTemplate === 'ledgerflow')) {
        const projRes = await createProject({
          team_id: teamRes.team.id,
          name: projectName.trim() || (projectTemplate === 'ledgerflow' ? 'LedgerFlow Sandbox' : 'First Product'),
          problem_statement: projectProblem.trim(),
          template_key: projectTemplate,
          selected_agents: ['nova', 'pixel'],
        });
        createdProjectId = projRes.project.id;
      }
      await onRefreshMe();
      onCompleted(teamRes.team.id, createdProjectId);
    } catch (err: any) {
      setError(err?.message || 'Failed to complete workspace setup');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 px-4 py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/25 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300">
            <Rocket className="h-3.5 w-3.5" />
            Workspace Onboarding
          </span>
          <h1 className="mt-3 text-2xl font-bold text-white sm:text-3xl">Set up your COFRAME team</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Signed in as <span className="text-slate-200 font-medium">{profile.email}</span>
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Pending Invitations */}
        {pendingInvitations.length > 0 && (
          <div className="rounded-2xl border border-cyan-500/30 bg-cyan-950/20 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-cyan-200">
              <Mail className="h-4 w-4 text-cyan-400" />
              Pending Team Invitations ({pendingInvitations.length})
            </div>
            <div className="space-y-2.5">
              {pendingInvitations.map((inv) => (
                <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/90 p-3.5">
                  <div>
                    <div className="text-sm font-semibold text-white">{inv.team_name || inv.team_id}</div>
                    <div className="text-xs text-slate-400">Invited as <span className="uppercase text-cyan-300 font-semibold">{inv.role}</span></div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleDeclineInvite(inv)}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleAcceptInvite(inv)}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Join Team
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Create Team + First Project Form */}
        <form onSubmit={handleCreateTeamAndProject} className="rounded-2xl border border-slate-800 bg-[#0D1322] p-6 space-y-5 shadow-xl">
          <div className="flex items-center gap-2 text-sm font-bold text-white border-b border-slate-800 pb-3">
            <Users className="h-4 w-4 text-indigo-400" />
            Create a new team
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Your display name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Role / job title</label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Founder, Product Engineer, PM..."
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Team name *</label>
              <input
                type="text"
                required
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Acme Product Studio"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Team focus (optional)</label>
              <input
                type="text"
                value={teamDescription}
                onChange={(e) => setTeamDescription(e.target.value)}
                placeholder="Core B2B platform & workflows"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-4">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={createFirstProject}
                onChange={(e) => setCreateFirstProject(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 text-cyan-400"
              />
              <span className="text-xs font-semibold text-white">Launch my first project right away</span>
            </label>

            {createFirstProject && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setProjectTemplate('blank')}
                    className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                      projectTemplate === 'blank'
                        ? 'border-cyan-400 bg-cyan-500/10 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    <div className="font-bold">Custom Product</div>
                    <div className="mt-0.5 text-[11px] opacity-80">Build from your own idea & requirements</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectTemplate('ledgerflow')}
                    className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                      projectTemplate === 'ledgerflow'
                        ? 'border-indigo-400 bg-indigo-500/10 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    <div className="font-bold">LedgerFlow Template</div>
                    <div className="mt-0.5 text-[11px] opacity-80">Preloaded expense governance sandbox</div>
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Project name</label>
                  <input
                    type="text"
                    required={createFirstProject && projectTemplate === 'blank'}
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder={projectTemplate === 'ledgerflow' ? 'LedgerFlow FinOps' : 'Customer Support Copilot'}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Problem statement (for NOVA & PIXEL)</label>
                  <textarea
                    rows={2}
                    value={projectProblem}
                    onChange={(e) => setProjectProblem(e.target.value)}
                    placeholder="What user problem are you solving in this project?"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 py-3 text-sm font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
            Create team & enter COFRAME
          </button>
        </form>
      </div>
    </div>
  );
};
