import React, { useEffect, useState } from 'react';
import {
  FileText,
  Plus,
  History,
  RotateCcw,
  Download,
  Save,
  Eye,
  Code2,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { ArtifactVersionItem, ProjectArtifact, ProjectInfo } from '../../types';
import {
  createProjectArtifact,
  fetchArtifactWithVersions,
  fetchProjectArtifacts,
  restoreArtifactVersion,
  updateProjectArtifact,
} from '../../lib/api';

interface ArtifactsManagerViewProps {
  project: ProjectInfo;
  canEdit: boolean;
  onRefreshProject: () => void;
}

const ARTIFACT_TYPES = [
  { value: 'prd', label: 'Product Requirements (PRD)' },
  { value: 'spec', label: 'Feature Specification' },
  { value: 'user_stories', label: 'User Stories' },
  { value: 'design_description', label: 'Design Description' },
  { value: 'code', label: 'Generated Code' },
  { value: 'ui_prototype', label: 'UI Prototype (Sandboxed HTML)' },
  { value: 'product_plan', label: 'Product Plan' },
];

export const ArtifactsManagerView: React.FC<ArtifactsManagerViewProps> = ({
  project,
  canEdit,
  onRefreshProject,
}) => {
  const [artifacts, setArtifacts] = useState<ProjectArtifact[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [versions, setVersions] = useState<ArtifactVersionItem[]>([]);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [changeSummary, setChangeSummary] = useState('');
  const [showPreview, setShowPreview] = useState(true);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newType, setNewType] = useState('spec');
  const [newTitle, setNewTitle] = useState('');
  const [newFormat, setNewFormat] = useState<'markdown' | 'json' | 'tsx' | 'html'>('markdown');
  const [newContent, setNewContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selectedArtifact = artifacts.find((a) => a.id === selectedId) || null;

  const loadList = async () => {
    setLoading(true);
    try {
      const res = await fetchProjectArtifacts(project.id);
      const list = res.artifacts || [];
      setArtifacts(list);
      if (list.length > 0 && (!selectedId || !list.some((a) => a.id === selectedId))) {
        setSelectedId(list[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load artifacts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList();
  }, [project.id]);

  useEffect(() => {
    if (!selectedId) return;
    fetchArtifactWithVersions(project.id, selectedId)
      .then((res) => {
        setEditTitle(res.artifact.title);
        setEditContent(res.artifact.content || '');
        setVersions(res.versions || []);
        setChangeSummary('');
      })
      .catch(() => {
        // Ignore transient version load failure
      });
  }, [project.id, selectedId]);

  const handleSave = async () => {
    if (!selectedArtifact) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await updateProjectArtifact(project.id, selectedArtifact.id, {
        title: editTitle.trim(),
        content: editContent,
        change_summary: changeSummary.trim() || 'Manual artifact update',
      });
      await loadList();
      const vRes = await fetchArtifactWithVersions(project.id, selectedArtifact.id);
      setVersions(vRes.versions || []);
      onRefreshProject();
      setSuccess(`Saved version v${vRes.artifact.current_version}.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to save artifact');
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async (version: number) => {
    if (!selectedArtifact) return;
    setSaving(true);
    setError(null);
    try {
      const res = await restoreArtifactVersion(project.id, selectedArtifact.id, version);
      setEditContent(res.artifact.content);
      await loadList();
      const vRes = await fetchArtifactWithVersions(project.id, selectedArtifact.id);
      setVersions(vRes.versions || []);
      onRefreshProject();
      setSuccess(`Restored v${version} as new version v${res.artifact.current_version}.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to restore version');
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await createProjectArtifact(project.id, {
        artifact_type: newType,
        title: newTitle.trim(),
        format: newFormat,
        content: newContent,
      });
      setShowNewForm(false);
      setNewTitle('');
      setNewContent('');
      await loadList();
      setSelectedId(res.artifact.id);
      onRefreshProject();
    } catch (err: any) {
      setError(err?.message || 'Could not create artifact');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    if (!selectedArtifact) return;
    const extMap: Record<string, string> = { json: 'json', html: 'html', tsx: 'tsx', markdown: 'md' };
    const ext = extMap[selectedArtifact.format] || 'md';
    const blob = new Blob([editContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedArtifact.slug}-v${selectedArtifact.current_version}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-12 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0D1322] p-5">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <FileText className="h-4 w-4 text-cyan-400" />
            {project.name} · Versioned Artifacts & Isolated Preview
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            All PRDs, specs, code, and prototypes are persisted with full revision history.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-4 py-2 text-xs font-bold text-slate-950 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New Artifact
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-400" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{success}</span>
        </div>
      )}

      {showNewForm && (
        <form onSubmit={handleCreate} className="rounded-2xl border border-cyan-500/30 bg-[#0D1322] p-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Artifact Type</label>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                {ARTIFACT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Format</label>
              <select
                value={newFormat}
                onChange={(e) => setNewFormat(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="markdown">Markdown</option>
                <option value="html">HTML Prototype (Sandboxed)</option>
                <option value="tsx">React / TSX Code</option>
                <option value="json">Structured JSON</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Title *</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Authentication Flow Spec"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
          <textarea
            rows={5}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Write initial content..."
            className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-white"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 cursor-pointer"
            >
              Create Artifact
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-400 py-8">
          <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
          Loading artifacts...
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Artifact Sidebar List */}
          <div className="rounded-2xl border border-slate-800 bg-[#0D1322] p-3 space-y-1.5 h-fit">
            {artifacts.length === 0 && (
              <p className="p-3 text-xs text-slate-400">No artifacts yet. Create one above or approve a proposal.</p>
            )}
            {artifacts.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelectedId(a.id)}
                className={`w-full rounded-xl px-3 py-2.5 text-left transition cursor-pointer ${
                  selectedId === a.id
                    ? 'bg-cyan-500/15 border border-cyan-500/30 text-white'
                    : 'text-slate-300 hover:bg-slate-800/70'
                }`}
              >
                <div className="truncate text-xs font-semibold">{a.title}</div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span className="uppercase">{a.artifact_type}</span>
                  <span className="font-mono text-cyan-300">v{a.current_version}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Active Artifact Workspace */}
          {selectedArtifact && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-800 bg-[#0D1322] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-bold text-white"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPreview((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                    >
                      {showPreview ? <Code2 className="h-3.5 w-3.5 text-cyan-400" /> : <Eye className="h-3.5 w-3.5 text-cyan-400" />}
                      {showPreview ? 'Edit Source' : 'Live Preview'}
                    </button>
                    <button
                      type="button"
                      onClick={handleExport}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export
                    </button>
                  </div>
                </div>

                {showPreview && (selectedArtifact.format === 'html' || selectedArtifact.artifact_type === 'ui_prototype') && editContent.trim().startsWith('<') ? (
                  <div className="rounded-xl border border-slate-700 bg-white overflow-hidden">
                    <div className="bg-slate-900 px-3 py-1.5 text-[10px] text-slate-400 flex items-center justify-between border-b border-slate-800">
                      <span>Isolated Sandboxed Prototype Preview (no origin or credential access)</span>
                      <span className="font-mono text-cyan-300">sandbox=&quot;allow-scripts&quot;</span>
                    </div>
                    <iframe
                      title={selectedArtifact.title}
                      sandbox="allow-scripts"
                      srcDoc={editContent}
                      className="w-full h-[380px] border-0 bg-white"
                    />
                  </div>
                ) : (
                  <textarea
                    rows={14}
                    disabled={!canEdit}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:border-cyan-400 focus:outline-none"
                  />
                )}

                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                    <input
                      type="text"
                      value={changeSummary}
                      onChange={(e) => setChangeSummary(e.target.value)}
                      placeholder="Change summary for version history..."
                      className="flex-1 min-w-[200px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSave}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                      Save New Version
                    </button>
                  </div>
                )}
              </div>

              {/* Version History */}
              <div className="rounded-2xl border border-slate-800 bg-[#0D1322] p-5 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <History className="h-4 w-4 text-indigo-400" />
                  Version History ({versions.length})
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {versions.map((v) => (
                    <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="font-mono font-bold text-cyan-300">v{v.version}</span>
                        <span className="ml-2 text-slate-200">{v.change_summary}</span>
                        <span className="ml-2 text-[11px] text-slate-500">{v.created_at?.slice(0, 16)}</span>
                      </div>
                      {canEdit && v.version !== selectedArtifact.current_version && (
                        <button
                          type="button"
                          onClick={() => handleRestore(v.version)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restore
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
