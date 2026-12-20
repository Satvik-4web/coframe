/**
 * COFRAME Production Authentication Client (Supabase Auth GoTrue REST + Backend fallback).
 * Zero external SDK runtime dependency; persists tokens safely in localStorage,
 * automatically refreshes expiring JWTs, and supports Google OAuth redirects.
 */

export interface StoredAuthSession {
  access_token: string;
  refresh_token: string;
  expires_at: number; // Unix seconds
  user: {
    id: string;
    email?: string;
    user_metadata?: Record<string, any>;
  };
}

const SESSION_KEY = 'coframe_auth_session_v1';

let _supabaseUrl = String((import.meta as any).env?.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
let _supabaseAnonKey = String((import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '');
const rawApiUrl = (import.meta as any).env?.VITE_API_URL;
const API_BASE = rawApiUrl ? `${String(rawApiUrl).replace(/\/+$/, '')}/api` : '/api';

type AuthListener = (session: StoredAuthSession | null) => void;
const _listeners = new Set<AuthListener>();
let _refreshInFlight: Promise<StoredAuthSession | null> | null = null;

export function configureSupabaseAuth(url?: string, anonKey?: string): void {
  if (url && !_supabaseUrl) _supabaseUrl = url.replace(/\/+$/, '');
  if (anonKey && !_supabaseAnonKey) _supabaseAnonKey = anonKey;
}

export function isSupabaseClientConfigured(): boolean {
  return Boolean(_supabaseUrl && _supabaseAnonKey);
}

export function subscribeAuthSession(listener: AuthListener): () => void {
  _listeners.add(listener);
  return () => {
    _listeners.delete(listener);
  };
}

function _emit(session: StoredAuthSession | null): void {
  _listeners.forEach((fn) => {
    try {
      fn(session);
    } catch {
      // ignore subscriber error
    }
  });
}

export function getStoredSession(): StoredAuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.access_token !== 'string') return null;
    return parsed as StoredAuthSession;
  } catch {
    return null;
  }
}

export function setStoredSession(session: StoredAuthSession | null): void {
  if (!session) {
    localStorage.removeItem(SESSION_KEY);
  } else {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }
  _emit(session);
}

function _normalizeAuthResponse(data: any): StoredAuthSession | null {
  const token = data?.access_token;
  if (!token) return null;
  const expiresIn = Number(data?.expires_in || 3600);
  const expiresAt = Number(data?.expires_at || Math.floor(Date.now() / 1000) + expiresIn);
  return {
    access_token: token,
    refresh_token: data?.refresh_token || '',
    expires_at: expiresAt,
    user: data?.user || { id: '', email: '' },
  };
}

export function parseOAuthCallbackFromUrl(): StoredAuthSession | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  if (!hash || !hash.includes('access_token=')) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const accessToken = params.get('access_token');
  if (!accessToken) return null;
  const refreshToken = params.get('refresh_token') || '';
  const expiresIn = Number(params.get('expires_in') || 3600);
  const session: StoredAuthSession = {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    user: { id: '' },
  };
  setStoredSession(session);
  // Clean sensitive fragment out of address bar
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return session;
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  fullName?: string;
}): Promise<{ session: StoredAuthSession | null; verificationRequired: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: params.email.trim(),
      password: params.password,
      full_name: params.fullName?.trim() || undefined,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || data?.msg || 'Registration failed');
  }
  const session = _normalizeAuthResponse(data?.session || data);
  if (session) {
    setStoredSession(session);
  }
  return {
    session,
    verificationRequired: Boolean(data?.verification_required ?? !session),
    message: data?.message || 'Account created. Please verify your email.',
  };
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
}): Promise<StoredAuthSession> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: params.email.trim(),
      password: params.password,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || data?.msg || 'Invalid email or password');
  }
  const session = _normalizeAuthResponse(data);
  if (!session) {
    throw new Error('Authentication server did not return an active session');
  }
  setStoredSession(session);
  return session;
}

export async function refreshAuthSession(): Promise<StoredAuthSession | null> {
  if (_refreshInFlight) return _refreshInFlight;

  const current = getStoredSession();
  if (!current?.refresh_token) return null;

  _refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: current.refresh_token }),
      });
      if (!res.ok) {
        if (res.status === 400 || res.status === 401) {
          setStoredSession(null);
        }
        return null;
      }
      const data = await res.json().catch(() => ({}));
      const next = _normalizeAuthResponse(data);
      if (next) {
        setStoredSession(next);
        return next;
      }
      return null;
    } catch {
      return null;
    } finally {
      _refreshInFlight = null;
    }
  })();

  return _refreshInFlight;
}

export async function getValidAccessToken(): Promise<string | null> {
  const session = getStoredSession();
  if (!session) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (session.expires_at && session.expires_at - nowSec < 60 && session.refresh_token) {
    const refreshed = await refreshAuthSession();
    return refreshed?.access_token || null;
  }
  return session.access_token;
}

export async function sendPasswordRecoveryEmail(email: string): Promise<string> {
  const res = await fetch(`${API_BASE}/auth/recover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim() }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || 'Failed to initiate password recovery');
  }
  return data?.message || 'Password reset link sent if account exists.';
}

export async function resendVerificationEmail(email: string): Promise<string> {
  const res = await fetch(`${API_BASE}/auth/resend-verification`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim() }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || 'Could not resend verification email');
  }
  return data?.message || 'Verification email sent.';
}

export async function signOutAuth(): Promise<void> {
  const session = getStoredSession();
  try {
    if (session?.access_token) {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
    }
  } catch {
    // Ignore network logout failures cleanly
  } finally {
    setStoredSession(null);
  }
}

export function startGoogleOAuthRedirect(): void {
  if (!_supabaseUrl) {
    throw new Error('Google OAuth requires Supabase Auth configuration.');
  }
  const redirectTo = encodeURIComponent(window.location.origin);
  window.location.href = `${_supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${redirectTo}`;
}
