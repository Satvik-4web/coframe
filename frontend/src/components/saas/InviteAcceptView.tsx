import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail, XCircle, Loader2, ArrowRight, Shield } from 'lucide-react';
import { TeamInvitation } from '../../types';
import { acceptInvitation, declineInvitation, inspectInvitation } from '../../lib/api';

interface InviteAcceptViewProps {
  token: string;
  isAuthenticated: boolean;
  onRequireAuth: (teamName?: string) => void;
  onAccepted: (teamId: string) => void;
  onDismiss: () => void;
}

export const InviteAcceptView: React.FC<InviteAcceptViewProps> = ({
  token,
  isAuthenticated,
  onRequireAuth,
  onAccepted,
  onDismiss,
}) => {
  const [invitation, setInvitation] = useState<TeamInvitation | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    inspectInvitation(token)
      .then((res) => {
        setInvitation(res.invitation);
        setError(null);
      })
      .catch((err) => setError(err?.message || 'Invitation link is invalid or expired.'))
      .finally(() => setLoading(false));
  }, [token]);

  const handleAccept = async () => {
    if (!isAuthenticated) {
      onRequireAuth(invitation?.team_name);
      return;
    }
    setActing(true);
    setError(null);
    try {
      const res = await acceptInvitation(token);
      onAccepted(res.team_id);
    } catch (err: any) {
      setError(err?.message || 'Failed to accept invitation');
    } finally {
      setActing(false);
    }
  };

  const handleDecline = async () => {
    if (!isAuthenticated) {
      onDismiss();
      return;
    }
    setActing(true);
    try {
      await declineInvitation(token);
      onDismiss();
    } catch (err: any) {
      setError(err?.message || 'Failed to decline invitation');
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0D1322] p-7 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
            <Mail className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Team Invitation</h1>
            <p className="text-xs text-slate-400">COFRAME Multiplayer Workspace</p>
          </div>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-slate-300 py-6">
            <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
            Verifying invitation token...
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200 space-y-3">
            <div>{error}</div>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              Return to COFRAME
            </button>
          </div>
        )}

        {!loading && invitation && !error && (
          <>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
              <div className="text-xs text-slate-400">You were invited to join</div>
              <div className="text-xl font-bold text-white">{invitation.team_name || invitation.team_id}</div>
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-200">
                <Shield className="h-3.5 w-3.5" />
                Role: {invitation.role.toUpperCase()}
              </div>
              {invitation.status && invitation.status !== 'pending' && (
                <div className="text-xs text-amber-300 mt-1">Status: {invitation.status}</div>
              )}
            </div>

            {!isAuthenticated ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">
                  Sign in or create an account with the invited email address to accept this team invitation.
                </p>
                <button
                  type="button"
                  onClick={() => onRequireAuth(invitation.team_name)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 py-2.5 text-sm font-bold text-slate-950 hover:brightness-110 cursor-pointer"
                >
                  Sign in / Register to join
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={acting}
                  onClick={handleDecline}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" />
                  Decline
                </button>
                <button
                  type="button"
                  disabled={acting || invitation.status !== 'pending'}
                  onClick={handleAccept}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 py-2.5 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Accept Invitation
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
