import React from 'react';
import {
  Sparkles,
  ShieldCheck,
  Users,
  GitPullRequest,
  Layers,
  ArrowRight,
  Brain,
  Code2,
  Play,
  Lock,
} from 'lucide-react';
import { RuntimeConfig } from '../../types';

interface LandingPageProps {
  config: RuntimeConfig;
  onGetStarted: () => void;
  onSignIn: () => void;
  onEnterDemo?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  config,
  onGetStarted,
  onSignIn,
  onEnterDemo,
}) => {
  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col selection:bg-cyan-500/30">
      {/* Subtle architectural background glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 h-[520px] w-[520px] rounded-full bg-indigo-600/15 blur-[140px]" />
        <div className="absolute top-1/3 right-1/5 h-[420px] w-[420px] rounded-full bg-cyan-500/10 blur-[130px]" />
      </div>

      {/* Top Navigation */}
      <header className="relative z-10 border-b border-slate-800/80 bg-[#090E1A]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 font-bold text-slate-950 shadow-lg shadow-cyan-500/20">
              CF
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white">COFRAME</span>
                <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                  WORKSPACE
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Multiplayer Human + AI Product Studio</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {config.demo_enabled && onEnterDemo && (
              <button
                type="button"
                onClick={onEnterDemo}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:border-cyan-500/40 hover:text-white cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 text-cyan-400" />
                Local Demo
              </button>
            )}
            <button
              type="button"
              onClick={onSignIn}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800/60 cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 cursor-pointer"
            >
              Get started
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="relative z-10 mx-auto flex-1 max-w-6xl px-6 py-16 sm:py-24">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/25 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-medium text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" />
            Human-in-the-loop multiplayer product engineering
          </div>

          <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-6xl sm:leading-[1.08]">
            Build products together with{' '}
            <span className="bg-gradient-to-r from-cyan-300 via-sky-300 to-indigo-400 bg-clip-text text-transparent">
              specialized AI agents
            </span>
            .
          </h1>

          <p className="mt-6 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
            COFRAME is a persistent shared workspace where teams collaborate in real time alongside{' '}
            <strong className="text-white">NOVA</strong> (AI Product Strategist) and{' '}
            <strong className="text-white">PIXEL</strong> (AI Prototype Engineer). Agents never overwrite
            your work silently—every change lands as a reviewable proposal with full traceability.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onGetStarted}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-xl shadow-cyan-500/20 transition hover:brightness-110 cursor-pointer"
            >
              Create team workspace
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-6 py-3.5 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 cursor-pointer"
            >
              Sign in to existing workspace
            </button>

            {config.demo_enabled && onEnterDemo && (
              <button
                type="button"
                onClick={onEnterDemo}
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-5 py-3.5 text-sm font-medium text-indigo-200 transition hover:bg-indigo-500/20 cursor-pointer"
              >
                <Play className="h-4 w-4 text-indigo-300" />
                Try LedgerFlow Demo
              </button>
            )}
          </div>
        </div>

        {/* 4 Core Pillars */}
        <section className="mt-20 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-[#0D1322]/90 p-6">
            <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
              <Brain className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-white">Shared Project Memory</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Separates confirmed requirements, approved decisions, rejected paths, and draft ideas so agents stay aligned across sessions.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0D1322]/90 p-6">
            <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
              <Users className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-white">Live Multi-Tenant Teams</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Invite collaborators with Owner, Admin, Member, and Viewer roles. Strict backend isolation keeps every workspace private.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0D1322]/90 p-6">
            <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-white">Proposal Control Gates</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Review before/after diffs, detect conflicts automatically, approve high-impact decisions safely, or redirect agents with guidance.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0D1322]/90 p-6">
            <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300 border border-sky-500/25">
              <Layers className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-white">Versioned Artifacts</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Persist PRDs, technical specs, user stories, code, and interactive UI prototypes with full revision history and 1-click restore.
            </p>
          </div>
        </section>

        {/* Agents showcase strip */}
        <section className="mt-10 grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#0F172A] to-[#0B101D] p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 font-bold text-xs border border-indigo-500/30">
                  NV
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">NOVA · AI Product Strategist</h3>
                  <p className="text-xs text-slate-400">Requirements, Trade-offs & Verification</p>
                </div>
              </div>
              <GitPullRequest className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              Clarifies ambiguous product ideas, prioritizes features, surfaces missing edge cases, and produces structured PRDs awaiting human sign-off.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#0E1A28] to-[#0B101D] p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300 font-bold text-xs border border-cyan-500/30">
                  PX
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">PIXEL · AI Prototype Engineer</h3>
                  <p className="text-xs text-slate-400">UI Prototypes, Components & Artifacts</p>
                </div>
              </div>
              <Code2 className="h-4 w-4 text-cyan-400" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              Turns confirmed requirements into versioned artifacts and interactive prototypes, submitting inspectable proposals rather than silent edits.
            </p>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6">
          <span>COFRAME · Human-Governed AI Collaboration Platform</span>
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <Lock className="h-3.5 w-3.5 text-cyan-400" />
            Mode: {config.mode.toUpperCase()} · Supabase Auth + PostgreSQL Ready
          </span>
        </div>
      </footer>
    </div>
  );
};
