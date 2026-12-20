import React, { useState } from 'react';
import { X, Rocket, Layers, Plus, Trash2, Loader2, AlertCircle } from 'lucide-react';
import { createProject } from '../../lib/api';
import { ProjectInfo } from '../../types';

interface CreateProjectModalProps {
  isOpen: boolean;
  teamId: string;
  teamName: string;
  onClose: () => void;
  onCreated: (project: ProjectInfo) => void;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({
  isOpen,
  teamId,
  teamName,
  onClose,
  onCreated,
}) => {
  const [templateKey, setTemplateKey] = useState<'blank' | 'ledgerflow'>('blank');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [problemStatement, setProblemStatement] = useState('');
  const [targetUsers, setTargetUsers] = useState('');
  const [goalsText, setGoalsText] = useState('');
  const [selectedAgents, setSelectedAgents] = useState<string[]>(['nova', 'pixel']);
  const [requirements, setRequirements] = useState<Array<{ title: string; value: string }>>([]);
  const [newReqTitle, setNewReqTitle] = useState('');
  const [newReqValue, setNewReqValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleAgent = (agent: string) => {
    setSelectedAgents((prev) =>
      prev.includes(agent) ? (prev.length > 1 ? prev.filter((a) => a !== agent) : prev) : [...prev, agent]
    );
  };

  const addRequirement = () => {
    if (!newReqTitle.trim() || !newReqValue.trim()) return;
    setRequirements((prev) => [...prev, { title: newReqTitle.trim(), value: newReqValue.trim() }]);
    setNewReqTitle('');
    setNewReqValue('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Project name is required.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const goals = goalsText
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean);
      const res = await createProject({
        team_id: teamId,
        name: name.trim(),
        description: description.trim(),
        problem_statement: problemStatement.trim(),
        target_users: targetUsers.trim(),
        product_goals: goals,
        template_key: templateKey,
        selected_agents: selectedAgents,
        requirements,
      });
      onCreated(res.project);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not create project');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-[#0D1322] text-slate-100 shadow-2xl overflow-hidden my-6">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-white">Create New Project</h2>
            <p className="text-xs text-slate-400">Team: {teamName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Template Picker */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTemplateKey('blank')}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                templateKey === 'blank'
                  ? 'border-cyan-400 bg-cyan-500/10 text-white'
                  : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Rocket className="h-4 w-4 text-cyan-400" />
                Custom Product Workspace
              </div>
              <p className="mt-1 text-[11px] opacity-80">
                Clean workspace grounded in your own goals, requirements, and artifacts.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setTemplateKey('ledgerflow');
                if (!name) setName('LedgerFlow FinOps Copy');
              }}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                templateKey === 'ledgerflow'
                  ? 'border-indigo-400 bg-indigo-500/10 text-white'
                  : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Layers className="h-4 w-4 text-indigo-400" />
                LedgerFlow Template
              </div>
              <p className="mt-1 text-[11px] opacity-80">
                Isolated copy of the expense governance product demo inside your team.
              </p>
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Project name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="AI Support Triage Platform"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Target users</label>
              <input
                type="text"
                value={targetUsers}
                onChange={(e) => setTargetUsers(e.target.value)}
                placeholder="Customer support leads & ops teams"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of what the product does"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Problem statement</label>
            <textarea
              rows={2}
              value={problemStatement}
              onChange={(e) => setProblemStatement(e.target.value)}
              placeholder="What friction or gap does this product address?"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Product goals (comma-separated)</label>
            <input
              type="text"
              value={goalsText}
              onChange={(e) => setGoalsText(e.target.value)}
              placeholder="Cut triage latency by 60%, Human sign-off on high-risk actions"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          {/* Active AI Agents */}
          <div>
            <label className="mb-2 block text-xs font-medium text-slate-300">Enabled AI Agents</label>
            <div className="flex flex-wrap gap-3">
              {(['nova', 'pixel'] as const).map((ag) => (
                <button
                  key={ag}
                  type="button"
                  onClick={() => toggleAgent(ag)}
                  className={`rounded-xl border px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                    selectedAgents.includes(ag)
                      ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {ag.toUpperCase()} · {ag === 'nova' ? 'Product Strategist' : 'Prototype Engineer'}
                </button>
              ))}
            </div>
          </div>

          {/* Initial Requirements */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-200">Initial Requirements (optional)</div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newReqTitle}
                onChange={(e) => setNewReqTitle(e.target.value)}
                placeholder="Requirement title (e.g. SLA Target)"
                className="flex-1 min-w-[160px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
              <input
                type="text"
                value={newReqValue}
                onChange={(e) => setNewReqValue(e.target.value)}
                placeholder="Value (e.g. < 200ms response)"
                className="flex-1 min-w-[160px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={addRequirement}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
            {requirements.length > 0 && (
              <ul className="space-y-1.5">
                {requirements.map((r, i) => (
                  <li key={i} className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-1.5 text-xs">
                    <span>
                      <strong className="text-white">{r.title}:</strong>{' '}
                      <span className="text-slate-300">{r.value}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setRequirements((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-5 py-2 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create Project
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
