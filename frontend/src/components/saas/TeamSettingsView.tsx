import React, { useEffect, useState } from 'react';
import {
  Users,
  UserPlus,
  Copy,
  Check,
  Trash2,
  Shield,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { TeamDetailResponse, TeamRole } from '../../types';
import {
  createTeamInvitation,
  fetchTeamDetail,
  removeTeamMember,
  revokeTeamInvitation,
  updateTeam,
  updateTeamMemberRole,
} from '../../lib/api';

interface TeamSettingsViewProps {
  teamId: string;
  currentUserId: string;
  onTeamUpdated: () => Promise<void>;
}

const ROLE_LABELS: Record<TeamRole, string> = {
  owner: 'Owner · Full control, billing/archive & role management',
  admin: 'Admin · Manage members, projects & approve high-impact proposals',
  member: 'Member · Chat, edit requirements, create proposals & artifacts',
  viewer: 'Viewer · Read-only visibility across workspace',
};

export const TeamSettingsView: React.FC<TeamSettingsViewProps> = ({
  teamId,
  currentUserId,
  onTeamUpdated,
}) => {
  const [detail, setDetail] = useState<TeamDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [teamName, setTeamName] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<TeamRole>('member');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTeamDetail(teamId);
      setDetail(data);
      setTeamName(data.team.name);
      setTeamDesc(data.team.description || '');
    } catch (err: any) {
      setError(err?.message || 'Failed to load team details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [teamId]);

  const myRole = detail?.team.role || 'member';
  const canManageMembers = myRole === 'owner' || myRole === 'admin';
  const canEditTeam = myRole === 'owner' || myRole === 'admin';

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await updateTeam(teamId, { name: teamName.trim(), description: teamDesc.trim() });
      setSuccess('Team settings saved.');
      await loadDetail();
      await onTeamUpdated();
    } catch (err: any) {
      setError(err?.message || 'Could not update team');
    } finally {
      setSaving(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await createTeamInvitation(teamId, inviteEmail.trim(), inviteRole);
      setInviteEmail('');
      setSuccess(`Invitation created for ${res.invitation.email}. Share the invite link below if email delivery is disabled.`);
      await loadDetail();
    } catch (err: any) {
      setError(err?.message || 'Failed to create invitation');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyInviteLink = (token: string) => {
    const link = `${window.location.origin}/?invite=${token}`;
    navigator.clipboard?.writeText(link);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  if (loading && !detail) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-300 py-10">
        <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
        Loading team settings...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <div>
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Users className="h-5 w-5 text-cyan-400" />
          Team Settings & Access Control
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Manage team profile, member permissions, and collaborator invitations.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Team Metadata */}
      <form onSubmit={handleSaveTeam} className="rounded-2xl border border-slate-800 bg-[#0D1322] p-6 space-y-4">
        <h2 className="text-sm font-bold text-white">Team Profile</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Team name</label>
            <input
              type="text"
              disabled={!canEditTeam}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Description</label>
            <input
              type="text"
              disabled={!canEditTeam}
              value={teamDesc}
              onChange={(e) => setTeamDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-60"
            />
          </div>
        </div>
        {canEditTeam && (
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            Save Changes
          </button>
        )}
      </form>

      {/* Invite Collaborator */}
      {canManageMembers && (
        <form onSubmit={handleInvite} className="rounded-2xl border border-slate-800 bg-[#0D1322] p-6 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-indigo-400" />
            Invite Teammate
          </h2>
          <div className="flex flex-wrap gap-3">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="flex-1 min-w-[220px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
            <select
              aria-label="Invite role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as TeamRole)}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            >
              {myRole === 'owner' && <option value="owner">Owner</option>}
              <option value="admin">Admin</option>
              <option value="member">Member</option>
              <option value="viewer">Viewer</option>
            </select>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-5 py-2 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              Send Invite
            </button>
          </div>
        </form>
      )}

      {/* Pending Invitations */}
      {detail && detail.invitations.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-[#0D1322] p-6 space-y-3">
          <h2 className="text-sm font-bold text-white">Pending Invitations</h2>
          <div className="space-y-2">
            {detail.invitations.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs">
                <div>
                  <span className="font-semibold text-white">{inv.email}</span>{' '}
                  <span className="ml-2 rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-300">
                    {inv.role}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyInviteLink(inv.token)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    {copiedToken === inv.token ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedToken === inv.token ? 'Copied' : 'Copy Invite Link'}
                  </button>
                  {canManageMembers && (
                    <button
                      type="button"
                      onClick={async () => {
                        await revokeTeamInvitation(teamId, inv.id);
                        await loadDetail();
                      }}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
                      title="Revoke invitation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Members Directory */}
      {detail && (
        <div className="rounded-2xl border border-slate-800 bg-[#0D1322] p-6 space-y-4">
          <h2 className="text-sm font-bold text-white">Team Members ({detail.members.length})</h2>
          <div className="space-y-2.5">
            {detail.members.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3">
                <div>
                  <div className="text-sm font-semibold text-white">
                    {m.display_name || m.email}{' '}
                    {m.user_id === currentUserId && (
                      <span className="ml-1.5 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] text-cyan-300">You</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400">{m.email} {m.job_title ? `· ${m.job_title}` : ''}</div>
                </div>

                <div className="flex items-center gap-2">
                  {canManageMembers ? (
                    <select
                      aria-label={`Role for ${m.email}`}
                      value={m.role}
                      disabled={m.role === 'owner' && myRole !== 'owner'}
                      onChange={async (e) => {
                        try {
                          await updateTeamMemberRole(teamId, m.user_id, e.target.value as TeamRole);
                          await loadDetail();
                        } catch (err: any) {
                          setError(err?.message || 'Role update failed');
                        }
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      {myRole === 'owner' && <option value="owner">Owner</option>}
                      <option value="admin">Admin</option>
                      <option value="member">Member</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  ) : (
                    <span className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold uppercase text-slate-300">
                      {m.role}
                    </span>
                  )}

                  {(canManageMembers || m.user_id === currentUserId) && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await removeTeamMember(teamId, m.user_id);
                          await loadDetail();
                          await onTeamUpdated();
                        } catch (err: any) {
                          setError(err?.message || 'Could not remove member');
                        }
                      }}
                      className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                    >
                      {m.user_id === currentUserId ? 'Leave' : 'Remove'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-cyan-400" />
              Role Permission Matrix
            </div>
            {(Object.keys(ROLE_LABELS) as TeamRole[]).map((r) => (
              <div key={r} className="text-xs text-slate-400">{ROLE_LABELS[r]}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
