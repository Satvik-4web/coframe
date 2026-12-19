import { useState, useEffect, useCallback, useRef } from 'react';
import { FullProjectState, HumanIdentity } from '../types';
import { apiFetch, API_BASE, fetchProjectState } from '../lib/api';
import { getValidAccessToken } from '../lib/supabaseAuth';

export interface RealtimeStateOptions {
  projectId?: string | null;
  demoMode?: boolean;
  userId?: string | null;
}

export function useRealtimeState(options: RealtimeStateOptions = {}) {
  const projectId = options.projectId || null;
  const demoMode = Boolean(options.demoMode);
  const authUserId = options.userId || null;

  const [identity, setIdentity] = useState<HumanIdentity>(() => {
    if (authUserId) return authUserId;
    if (demoMode) {
      const saved = localStorage.getItem('coframe_identity');
      return saved === 'alex' || saved === 'maya' ? saved : null;
    }
    return null;
  });

  const [state, setState] = useState<FullProjectState | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(projectId));
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  const lastSeqRef = useRef<number>(0);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const wasConnectedOnceRef = useRef<boolean>(false);

  useEffect(() => {
    if (authUserId) {
      setIdentity(authUserId);
    } else if (!demoMode) {
      setIdentity(null);
    }
  }, [authUserId, demoMode]);

  useEffect(() => {
    if (projectId) {
      localStorage.setItem('coframe_active_project_id', projectId);
    } else {
      localStorage.removeItem('coframe_active_project_id');
      setState(null);
      setLoading(false);
    }
  }, [projectId]);

  const refresh = useCallback(async () => {
    if (!projectId) {
      setState(null);
      setLoading(false);
      return;
    }
    try {
      const data = await fetchProjectState(projectId);
      setState(data);
      if (Array.isArray(data.events) && data.events.length > 0) {
        const maxSeq = Math.max(...data.events.map((e) => e.sequence_no || 0));
        if (maxSeq > lastSeqRef.current) lastSeqRef.current = maxSeq;
      }
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to workspace');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const selectIdentity = useCallback((id: HumanIdentity) => {
    setIdentity(id);
    if (id && (id === 'alex' || id === 'maya')) {
      localStorage.setItem('coframe_identity', id);
    } else {
      localStorage.removeItem('coframe_identity');
    }
  }, []);

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    lastSeqRef.current = 0;
    wasConnectedOnceRef.current = false;
    refresh();
  }, [projectId, refresh]);

  useEffect(() => {
    if (!projectId) {
      setIsConnected(false);
      return;
    }

    const identityKey = authUserId || identity || (demoMode ? 'observer' : 'user');
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let reconnectAttempt = 0;
    let unmounted = false;

    const connect = async () => {
      if (unmounted) return;

      const token = await getValidAccessToken();
      if (!token && !(demoMode && projectId === 'demo-ledgerflow')) {
        setIsConnected(false);
        return;
      }

      const rawApiUrl = (import.meta as any).env?.VITE_API_URL;
      let wsOrigin: string;
      if (rawApiUrl) {
        wsOrigin = String(rawApiUrl).replace(/^http/, 'ws').replace(/\/+$/, '');
      } else {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        wsOrigin = `${protocol}//${window.location.host}`;
      }

      const query = token ? `?token=${encodeURIComponent(token)}` : '';
      const wsUrl = `${wsOrigin}/ws/${encodeURIComponent(projectId)}/${encodeURIComponent(identityKey)}${query}`;

      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setIsConnected(false);
        return;
      }

      ws.onopen = async () => {
        if (unmounted) return;
        setIsConnected(true);
        reconnectAttempt = 0;

        if (wasConnectedOnceRef.current && lastSeqRef.current > 0) {
          try {
            await apiFetch(`${API_BASE}/projects/${projectId}/events?since_sequence_no=${lastSeqRef.current}`);
          } catch {
            // Fall through to full state refresh
          }
          refresh();
        }
        wasConnectedOnceRef.current = true;
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.event_id) {
            if (seenEventIdsRef.current.has(msg.event_id)) return;
            seenEventIdsRef.current.add(msg.event_id);
            if (seenEventIdsRef.current.size > 500) {
              const first = seenEventIdsRef.current.values().next().value;
              if (first) seenEventIdsRef.current.delete(first);
            }
          }

          if (msg.type === 'PRESENCE_UPDATE' && Array.isArray(msg.online_members)) {
            setState((prev) =>
              prev ? { ...prev, online_members: msg.online_members } : prev
            );
          } else {
            refresh();
          }
        } catch {
          refresh();
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setIsConnected(false);
        reconnectAttempt += 1;
        const delayMs = Math.min(10000, 1500 * Math.min(reconnectAttempt, 6));
        reconnectTimer = window.setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        // Closed handler handles reconnect cleanly
      };
    };

    connect();

    const heartbeat = window.setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'PING' }));
      }
    }, 25000);

    return () => {
      unmounted = true;
      window.clearInterval(heartbeat);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [projectId, identity, authUserId, demoMode, refresh]);

  return {
    identity,
    selectIdentity,
    state,
    loading,
    error,
    isConnected,
    refresh,
  };
}
