import React, { useState } from 'react';
import { ProjectInfo, HumanIdentity, TeamSummary } from '../../types';
import { PruneModal } from '../prune/PruneModal';
import { getDisplayUserName, getDisplayUserRoleLabel } from '../../lib/permissions';
import {
  RotateCcw,
  Sparkles,
  Compass,
  Radio,
  Layers,
  Users,
  Info,
  ChevronDown,
  Shield,
  CheckCircle2,
  AlertCircle,
  Wifi,
  WifiOff,
  GitBranch,
  Menu,
  LogOut,
  FolderKanban,
} from 'lucide-react';
import { loadDemoScenario } from '../../lib/api';

interface TopBarProps {
  project?: ProjectInfo;
  activeTeam?: TeamSummary | null;
  identity: HumanIdentity;
  onlineMembers: string[];
  isConnected: boolean;
  onResetDemo: () => void;
  onSwitchIdentity: () => void;
  isResetting: boolean;
  onToggleDemoGuide?: () => void;
  isDemoGuideOpen?: boolean;
  onToggleCollaboratorsPanel?: () => void;
  isCollaboratorsPanelOpen?: boolean;
  isCleanBaseline?: boolean;
  onRefresh?: () => void;
  onToggleNavigation?: () => void;
  isDemoMode?: boolean;
  onOpenDashboard?: () => void;
  onSignOut?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  project,
  activeTeam,
  identity,
  onlineMembers,
  isConnected,
  onResetDemo,
  onSwitchIdentity,
  isResetting,
  onToggleDemoGuide,
  isDemoGuideOpen = false,
  onToggleCollaboratorsPanel,
  isCollaboratorsPanelOpen = false,
  isCleanBaseline = false,
  onRefresh,
  onToggleNavigation,
  isDemoMode = false,
  onOpenDashboard,
  onSignOut,
}) => {
  const [showPruneModal, setShowPruneModal] = useState(false);
  const [showVersionTooltip, setShowVersionTooltip] = useState(false);
  const [showResetMenu, setShowResetMenu] = useState(false);
  const [isLoadingScenario, setIsLoadingScenario] = useState(false);

  const handleLoadDemoScenario = async () => {
    setShowResetMenu(false);
    setIsLoadingScenario(true);
    try {
      await loadDemoScenario();
      if (onRefresh) onRefresh();
    } catch {
      alert('Failed to load demo scenario');
    } finally {
      setIsLoadingScenario(false);
    }
  };

  const connectionLabel = isConnected ? 'Live' : 'Polling';

  return (
    <header className="h-[68px] shrink-0 border-b border-slate-200/80 bg-white/90 backdrop-blur-2xl px-4 sm:px-7 flex items-center justify-between z-30 select-none sticky top-0 shadow-[0_3px_18px_rgba(21,43,76,.055)]">
      {/* 1. Left: Project Breadcrumb & Status */}
      <div className="flex items-center gap-3 sm:gap-5">
        <button type="button" aria-label="Open navigation" onClick={onToggleNavigation} className="md:hidden rounded-lg p-1.5 text-slate-700 hover:bg-slate-100"><Menu className="h-5 w-5" /></button>
        {/* Project & Branch indicator */}
        <div className="flex items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-slate-900">
            <span className="w-2 h-2 rounded-full bg-cyan-500 ring-2 ring-cyan-500/20" />
            <span className="font-bold text-slate-900 tracking-tight truncate max-w-[160px]">
              {project?.name || activeTeam?.name || 'COFRAME'}
            </span>
          </div>
          <span className="hidden sm:inline text-slate-300">/</span>
          <div className="hidden sm:flex items-center gap-1 text-[11px] text-slate-500 font-mono bg-slate-100/70 px-1.5 py-0.5 rounded">
            <GitBranch className="w-3 h-3 text-slate-400" />
            <span>main</span>
          </div>
        </div>

        {/* Mode / Workspace Indicator */}
        {isDemoMode ? (
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
            <span className="text-slate-300">•</span>
            <span>{isCleanBaseline ? 'Clean Baseline' : 'Demo Scenario'}</span>
          </div>
        ) : (
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
            <span className="text-slate-300">•</span>
            <span>{activeTeam ? `${activeTeam.name} (${activeTeam.role})` : 'Production SaaS'}</span>
          </div>
        )}

        {/* Live WebSocket Connection */}
        <div
          className={`hidden sm:flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full transition-colors ${
            isConnected
              ? 'text-emerald-700 bg-emerald-50/70 border border-emerald-200/60'
              : 'text-amber-700 bg-amber-50/70 border border-amber-200/60'
          }`}
          title={isConnected ? 'Live WebSocket updates' : 'Live connection unavailable; checking for updates every 10 seconds'}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-ping'
            }`}
          />
          <span>{connectionLabel}</span>
        </div>
      </div>

      {/* 2. Centre: Version Telemetry Anchors */}
      <div className="hidden lg:flex items-center gap-2 text-xs relative">
        <div
          onMouseEnter={() => setShowVersionTooltip(true)}
          onMouseLeave={() => setShowVersionTooltip(false)}
          className="flex items-center gap-1.5 cursor-pointer bg-slate-50/80 hover:bg-slate-100/70 border border-slate-200/70 px-2 py-0.5 rounded-md transition"
        >
          <div className="flex items-center gap-1 text-[11px] text-slate-600">
            <Radio className="w-3 h-3 text-blue-600" />
            <span className="font-mono font-medium text-slate-900">ctx:v{project?.context_version ?? 1}</span>
          </div>
          <span className="text-slate-300">•</span>
          <div className="flex items-center gap-1 text-[11px] text-slate-600">
            <Layers className="w-3 h-3 text-sky-700" />
            <span className="font-mono font-medium text-slate-900">art:v{project?.artifact_version ?? 1}</span>
          </div>
        </div>

        {showVersionTooltip && (
          <div className="absolute top-9 left-1/2 -translate-x-1/2 w-64 bg-white rounded-lg border border-slate-200 p-3 shadow-lg z-50 text-xs text-slate-600 animate-in fade-in zoom-in-95 duration-100">
            <div className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-indigo-600" />
              <span>Version Provenance</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              <strong className="text-blue-600">Context:</strong> Increments with approved PRDs and human requirements.
            </p>
            <p className="text-[11px] mt-1 leading-relaxed">
              <strong className="text-sky-700">Artifact:</strong> Increments when changes merge into {project?.name || 'this project'}.
            </p>
          </div>
        )}
      </div>

      {/* 3. Right: Collaborators, Identity Switcher, Tools */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Collaborators Avatar Stack */}
        <div className="hidden sm:flex items-center -space-x-1" title="Active collaborators">
          {isDemoMode ? (
            <>
              <div
                className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-[10px] flex items-center justify-center ring-2 ring-white"
                title="Alex (Founder / Decision Owner)"
              >
                A
              </div>
              <div
                className="w-6 h-6 rounded-full bg-slate-600 text-white font-bold text-[10px] flex items-center justify-center ring-2 ring-white"
                title="Maya (Product Designer)"
              >
                M
              </div>
            </>
          ) : (
            <div
              className="w-6 h-6 rounded-full bg-cyan-600 text-white font-bold text-[10px] flex items-center justify-center ring-2 ring-white"
              title={getDisplayUserName(identity)}
            >
              {getDisplayUserName(identity).slice(0, 1).toUpperCase()}
            </div>
          )}
          <div
            className="w-6 h-6 rounded-full bg-indigo-500 text-white font-bold text-[10px] flex items-center justify-center ring-2 ring-white"
            title="NOVA (AI Product Strategist)"
          >
            N
          </div>
          <div
            className="w-6 h-6 rounded-full bg-cyan-700 text-white font-bold text-[10px] flex items-center justify-center ring-2 ring-white"
            title="PIXEL (AI Software Engineer)"
          >
            P
          </div>
        </div>

        {/* Team Panel Toggle */}
        {onToggleCollaboratorsPanel && (
          <button
            onClick={onToggleCollaboratorsPanel}
            aria-label="Toggle team drawer"
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
              isCollaboratorsPanelOpen
                ? 'bg-slate-100 text-slate-900'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
            title="Toggle Team Drawer"
          >
            <Users className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden md:inline text-[11px]">Team ({onlineMembers.length > 0 ? onlineMembers.length : 4})</span>
          </button>
        )}

        {/* Guided Demo Button (Local Demo Mode only) */}
        {isDemoMode && onToggleDemoGuide && (
          <button
            onClick={onToggleDemoGuide}
            className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 transition cursor-pointer ${
              isDemoGuideOpen
                ? 'bg-blue-600 text-white font-semibold'
                : 'bg-blue-50/70 hover:bg-blue-100/70 text-blue-700 border border-blue-200/50'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Guide</span>
          </button>
        )}

        {/* Active Team / Projects shortcut in Production SaaS Mode */}
        {!isDemoMode && onOpenDashboard && (
          <button
            type="button"
            onClick={onOpenDashboard}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition cursor-pointer border border-slate-200"
            title="Switch team or project"
          >
            <FolderKanban className="w-3.5 h-3.5 text-indigo-600" />
            <span>{activeTeam?.name || 'Projects'}</span>
          </button>
        )}

        {/* Identity Display / Switcher (Demo switches Alex<->Maya; SaaS shows authenticated user) */}
        {isDemoMode ? (
          <button
            onClick={onSwitchIdentity}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100/80 hover:bg-slate-200/80 text-xs font-medium text-slate-800 transition cursor-pointer border border-slate-200/60"
            title="Click to switch collaborator role (Alex ↔ Maya)"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                identity === 'alex' ? 'bg-blue-600' : 'bg-pink-600'
              }`}
            />
            <span className="font-semibold">{identity === 'alex' ? 'Alex' : 'Maya'}</span>
            <span className="hidden sm:inline text-[9px] text-slate-400 uppercase font-mono tracking-wider ml-0.5">Switch</span>
          </button>
        ) : (
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-xs font-medium text-slate-800 border border-slate-200"
            title={getDisplayUserRoleLabel(identity)}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-500" />
            <span className="font-semibold truncate max-w-[120px]">{getDisplayUserName(identity)}</span>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="ml-1 text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Cryptographic Prune Shield */}
        <button
          onClick={() => setShowPruneModal(true)}
          className="p-1 rounded-md text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
          title="Prune AI Cryptographic Seatbelts & Audit Receipts"
        >
          <Shield className="w-3.5 h-3.5 text-emerald-600" />
        </button>

        {/* Reset / Scenario Dropdown Menu (Local Demo Mode only) */}
        {isDemoMode && (
          <div className="relative">
            <button
              onClick={() => setShowResetMenu(!showResetMenu)}
              disabled={isResetting || isLoadingScenario}
              className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer flex items-center"
              title="Workspace Reset & Demo Scenarios"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isResetting || isLoadingScenario ? 'animate-spin text-indigo-600' : ''}`} />
            </button>

            {showResetMenu && (
              <div className="absolute right-0 top-8 w-52 bg-white rounded-lg border border-slate-200 shadow-xl z-50 p-1 space-y-0.5 text-xs">
                <button
                  onClick={() => {
                    setShowResetMenu(false);
                    onResetDemo();
                  }}
                  className="w-full text-left p-2 rounded-md hover:bg-rose-50 text-rose-700 transition"
                >
                  <div className="font-medium text-xs">Reset to Clean Baseline</div>
                  <div className="text-[10px] text-rose-500 font-normal">
                    Wipes proposals and starts fresh
                  </div>
                </button>
                <button
                  onClick={handleLoadDemoScenario}
                  className="w-full text-left p-2 rounded-md hover:bg-indigo-50 text-indigo-800 transition"
                >
                  <div className="font-medium text-xs">Load Demo Scenario</div>
                  <div className="text-[10px] text-indigo-600 font-normal">
                    Seeds proposals for walkthrough
                  </div>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <PruneModal isOpen={showPruneModal} onClose={() => setShowPruneModal(false)} />
    </header>
  );
};
