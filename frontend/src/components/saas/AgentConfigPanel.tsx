import React, { useEffect, useState } from 'react';
import { Sliders, Brain, Code2, Save, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { AgentConfigItem } from '../../types';
import { fetchAgentConfigs, updateAgentConfig } from '../../lib/api';

interface AgentConfigPanelProps {
  projectId: string;
  canEdit: boolean;
}

export const AgentConfigPanel: React.FC<AgentConfigPanelProps> = ({ projectId, canEdit }) => {
  const [configs, setConfigs] = useState<AgentConfigItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchAgentConfigs(projectId)
      .then((res) => setConfigs(res.configs || []))
      .catch((err) => setError(err?.message || 'Could not load agent settings'))
      .finally(() => setLoading(false));
  }, [projectId]);

  const updateLocal = (agentId: string, patch: Partial<AgentConfigItem>) => {
    setConfigs((prev) => prev.map((c) => (c.agent_id === agentId ? { ...c, ...patch } : c)));
  };

  const handleSave = async (cfg: AgentConfigItem) => {
    setSavingId(cfg.agent_id);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await updateAgentConfig(projectId, cfg.agent_id, {
        enabled: cfg.enabled,
        display_name: cfg.display_name,
        role_title: cfg.role_title,
        persona_prompt: cfg.persona_prompt,
        model_override: cfg.model_override || undefined,
        temperature: cfg.temperature,
        auto_propose: cfg.auto_propose,
      });
      setConfigs((prev) => prev.map((c) => (c.agent_id === cfg.agent_id ? res.config : c)));
      setSavedMsg(`${cfg.agent_id.toUpperCase()} configuration updated.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to save agent configuration');
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400 py-4">
        <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
        Loading agent configuration...
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#0D1322] p-6 space-y-5 text-slate-100">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="h-4 w-4 text-cyan-400" />
            Project Agent Configuration (NOVA & PIXEL)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Customize instructions, model behavior, and active status specifically for this project.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-400" />
          <span>{error}</span>
        </div>
      )}
      {savedMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{savedMsg}</span>
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {configs.map((cfg) => (
          <div key={cfg.agent_id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {cfg.agent_id === 'nova' ? (
                  <Brain className="h-4 w-4 text-indigo-400" />
                ) : (
                  <Code2 className="h-4 w-4 text-cyan-400" />
                )}
                <span className="font-bold text-sm text-white">{cfg.display_name || cfg.agent_id.toUpperCase()}</span>
                <span className="text-xs text-slate-400">· {cfg.role_title}</span>
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={cfg.enabled}
                  onChange={(e) => updateLocal(cfg.agent_id, { enabled: e.target.checked })}
                  className="rounded border-slate-600 text-cyan-400"
                />
                <span>{cfg.enabled ? 'Enabled' : 'Paused'}</span>
              </label>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Custom Project Instructions</label>
              <textarea
                rows={3}
                disabled={!canEdit}
                value={cfg.persona_prompt || ''}
                onChange={(e) => updateLocal(cfg.agent_id, { persona_prompt: e.target.value })}
                placeholder={`Optional domain guidelines for ${cfg.agent_id.toUpperCase()} on this project...`}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-white placeholder-slate-500 disabled:opacity-60"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">Model Override</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={cfg.model_override || ''}
                  onChange={(e) => updateLocal(cfg.agent_id, { model_override: e.target.value })}
                  placeholder="Default server model"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-xs text-white disabled:opacity-60"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Temperature ({cfg.temperature.toFixed(1)})
                </label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  disabled={!canEdit}
                  value={cfg.temperature}
                  onChange={(e) => updateLocal(cfg.agent_id, { temperature: parseFloat(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </div>
            </div>

            {canEdit && (
              <button
                type="button"
                disabled={savingId === cfg.agent_id}
                onClick={() => handleSave(cfg)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-700 cursor-pointer"
              >
                {savingId === cfg.agent_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save {cfg.agent_id.toUpperCase()} Settings
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
