import React, { useState } from 'react';
import {
  ArrowLeft,
  Mail,
  Lock,
  User,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { RuntimeConfig } from '../../types';
import {
  signInWithEmail,
  signUpWithEmail,
  sendPasswordRecoveryEmail,
  resendVerificationEmail,
  startGoogleOAuthRedirect,
} from '../../lib/supabaseAuth';

export type AuthMode = 'login' | 'signup' | 'recover';

interface AuthPageProps {
  config: RuntimeConfig;
  initialMode?: AuthMode;
  invitePendingTeam?: string | null;
  onBackToLanding: () => void;
  onAuthenticated: () => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  config,
  initialMode = 'login',
  invitePendingTeam,
  onBackToLanding,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [needsVerificationEmail, setNeedsVerificationEmail] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmail({ email, password });
        onAuthenticated();
      } else if (mode === 'signup') {
        const res = await signUpWithEmail({ email, password, fullName });
        if (res.session) {
          onAuthenticated();
        } else {
          setNeedsVerificationEmail(email.trim());
          setSuccessMsg(res.message);
        }
      } else {
        const msg = await sendPasswordRecoveryEmail(email);
        setSuccessMsg(msg);
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!needsVerificationEmail) return;
    setLoading(true);
    setError(null);
    try {
      const msg = await resendVerificationEmail(needsVerificationEmail);
      setSuccessMsg(msg);
    } catch (err: any) {
      setError(err?.message || 'Could not resend verification email');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col justify-center px-4 py-12">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute top-10 left-1/3 h-96 w-96 rounded-full bg-indigo-600/15 blur-[130px]" />
        <div className="absolute bottom-10 right-1/3 h-80 w-80 rounded-full bg-cyan-500/10 blur-[130px]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={onBackToLanding}
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to overview
        </button>

        <div className="rounded-2xl border border-slate-800 bg-[#0D1322]/95 p-7 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 font-bold text-slate-950">
              CF
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">
                {mode === 'login'
                  ? 'Sign in to COFRAME'
                  : mode === 'signup'
                  ? 'Create your COFRAME account'
                  : 'Reset your password'}
              </h1>
              <p className="text-xs text-slate-400">
                {invitePendingTeam
                  ? `Sign in or register to join "${invitePendingTeam}"`
                  : 'Access persistent team workspaces and AI collaborators'}
              </p>
            </div>
          </div>

          {!config.supabase_configured && (
            <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              <div>
                Supabase Auth environment variables are not configured on this server yet (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`).
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 space-y-2">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                <span>{successMsg}</span>
              </div>
              {needsVerificationEmail && (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300 hover:underline cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Resend verification email
                </button>
              )}
            </div>
          )}

          {/* Mode Tabs */}
          <div className="mb-5 grid grid-cols-3 rounded-xl bg-slate-900 p-1 border border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`rounded-lg py-2 font-medium transition cursor-pointer ${
                mode === 'login' ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('signup'); setError(null); }}
              className={`rounded-lg py-2 font-medium transition cursor-pointer ${
                mode === 'signup' ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign up
            </button>
            <button
              type="button"
              onClick={() => { setMode('recover'); setError(null); }}
              className={`rounded-lg py-2 font-medium transition cursor-pointer ${
                mode === 'recover' ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Reset
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Full name</label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ada Lovelace"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/90 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Work email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/90 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            {mode !== 'recover' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/90 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !config.supabase_configured}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'login'
                ? 'Sign in'
                : mode === 'signup'
                ? 'Create account'
                : 'Send recovery email'}
            </button>
          </form>

          {mode !== 'recover' && config.supabase_configured && config.supabase_url && (
            <div className="mt-5">
              <div className="relative mb-4 flex items-center justify-center">
                <div className="h-px w-full bg-slate-800" />
                <span className="bg-[#0D1322] px-3 text-[11px] uppercase tracking-wider text-slate-500">or</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    startGoogleOAuthRedirect();
                  } catch (err: any) {
                    setError(err?.message || 'Google OAuth unavailable');
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 cursor-pointer"
              >
                Continue with Google
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
