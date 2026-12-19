import React, { useState } from 'react';
import { User, Bell, KeyRound, LogOut, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { UserNotification, UserProfile } from '../../types';
import {
  fetchNotifications,
  markAllNotificationsRead,
  updateMyProfile,
} from '../../lib/api';
import { sendPasswordRecoveryEmail } from '../../lib/supabaseAuth';

interface AccountSettingsViewProps {
  profile: UserProfile;
  onProfileUpdated: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const AccountSettingsView: React.FC<AccountSettingsViewProps> = ({
  profile,
  onProfileUpdated,
  onSignOut,
}) => {
  const [fullName, setFullName] = useState(profile.full_name || '');
  const [displayName, setDisplayName] = useState(profile.display_name || '');
  const [jobTitle, setJobTitle] = useState(profile.job_title || '');
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [notifLoaded, setNotifLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await updateMyProfile({
        full_name: fullName.trim(),
        display_name: displayName.trim(),
        job_title: jobTitle.trim(),
      });
      await onProfileUpdated();
      setSuccess('Account profile updated.');
    } catch (err: any) {
      setError(err?.message || 'Could not update profile');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    setError(null);
    setSuccess(null);
    try {
      const msg = await sendPasswordRecoveryEmail(profile.email);
      setSuccess(msg);
    } catch (err: any) {
      setError(err?.message || 'Password reset request failed');
    }
  };

  const handleLoadNotifications = async () => {
    try {
      const res = await fetchNotifications(false);
      setNotifications(res.notifications || []);
      setNotifLoaded(true);
    } catch (err: any) {
      setError(err?.message || 'Could not load notifications');
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <User className="h-5 w-5 text-cyan-400" />
            Account Settings
          </h1>
          <p className="mt-1 text-xs text-slate-400">{profile.email}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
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

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-800 bg-[#0D1322] p-6 space-y-4">
        <h2 className="text-sm font-bold text-white">Profile Details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Full name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Display name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">Job title</label>
          <input
            type="text"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            placeholder="Product Manager, Staff Engineer..."
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Profile
          </button>

          <button
            type="button"
            onClick={handlePasswordReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
            Send Password Reset Email
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-slate-800 bg-[#0D1322] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Bell className="h-4 w-4 text-indigo-400" />
            Notifications
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLoadNotifications}
              className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              {notifLoaded ? 'Refresh' : 'Load Notifications'}
            </button>
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await markAllNotificationsRead();
                  await handleLoadNotifications();
                  await onProfileUpdated();
                }}
                className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-medium text-cyan-300 hover:bg-slate-800 cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>
        </div>

        {notifLoaded && notifications.length === 0 && (
          <p className="text-xs text-slate-400">You are all caught up.</p>
        )}

        {notifications.length > 0 && (
          <div className="space-y-2">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`rounded-xl border px-4 py-3 text-xs ${
                  n.is_read ? 'border-slate-800 bg-slate-900/40 text-slate-400' : 'border-cyan-500/30 bg-cyan-950/20 text-slate-100'
                }`}
              >
                <div className="font-semibold text-white">{n.title}</div>
                <div className="mt-0.5">{n.body}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
