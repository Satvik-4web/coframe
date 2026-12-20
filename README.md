# COFRAME — AI-Native Multiplayer Collaboration Platform

COFRAME is a persistent, multi-tenant collaboration workspace where teams work in real time alongside specialized AI agents (**NOVA** — AI Product Strategist, and **PIXEL** — AI Prototype Engineer).

Instead of allowing AI agents to silently overwrite files or drift out of context, COFRAME routes all AI changes through structured proposals, versioned Context Packs, team-scoped Role-Based Access Control (RBAC), and human approval gates.

---

## Core Capabilities

- **Dual Operating Modes**
  - **Production SaaS Mode (`COFRAME_MODE=production`)**: Verified Supabase Authentication (email/password, email verification, password reset, Google OAuth, persistent refreshable JWT sessions), multi-tenant Teams (`owner`, `admin`, `member`, `viewer`), invitations, dynamic custom projects, PostgreSQL persistence, and fail-secure rejection of unauthenticated or demo-bypass requests.
  - **Local Demo Mode (`COFRAME_MODE=demo`)**: Preserves the quick-start **LedgerFlow** expense-governance walkthrough (`Alex` & `Maya`), optional deterministic reset (`POST /api/demo/reset`), and guided demo stepper.
- **Multi-Tenant Teams & RBAC**: Full CRUD for teams, invitation tokens (`/api/invitations/{token}`), role permissions matrix, and strict cross-team isolation across REST routes and WebSockets.
- **Project-Specific AI Collaboration (NOVA & PIXEL)**:
  - Each project has isolated metadata (`problem_statement`, `target_users`, `product_goals`), per-project `AgentConfigurationModel` overrides (`enabled`, `persona_prompt`, `model_override`, `temperature`), and `ProjectContextModel` memory tracking confirmed decisions, rejected decisions, and conversation summaries.
- **Proposal Lifecycle & Concurrency Control**:
  - Atomic compare-and-swap (`apply_proposal_atomically`), selective requirement staleness checks, section conflict resolution, and human sign-off gates (`requires_decision`).
- **Versioned Artifacts & Sandboxed Preview**:
  - Create, edit, export, preview (HTML rendered inside `<iframe sandbox="allow-scripts">` without same-origin privileges), and restore prior versions of PRDs, feature specs, user stories, code, UI prototypes, and product plans.
- **Real-Time Multiplayer Collaboration**:
  - Token-authenticated WebSockets (`wss://` / `ws://`) synchronizing chat messages, NOVA/PIXEL outputs, proposal reviews, presence, and reconnection catch-up (`/events?since_sequence_no=...`).

---

## Local Development Setup

### Prerequisites
- Python 3.10+
- Node.js 18+ & npm
- Optional for Production Mode: Supabase project (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`) and PostgreSQL (`DATABASE_URL`).

### 1. Configure Environment
```bash
cp .env.example .env
```
- For **Local Demo Mode**: keep `COFRAME_MODE=demo`, `ALLOW_DEMO_MODE=true`.
- For **Production SaaS Mode locally**: set `COFRAME_MODE=production`, `ALLOW_DEMO_MODE=false`, configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`, and `DATABASE_URL`.

### 2. Build Frontend & Install Backend Dependencies
```bash
pip install -r requirements.txt
cd frontend
npm install
npm run build
cd ..
```

### 3. Run Locally
Unified server (serves API + built React SPA):
```bash
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

Or run FastAPI (`8000`) + Vite HMR (`5173`) side by side:
```bash
python -m uvicorn backend.app.main:app --port 8000 --reload
cd frontend && npm run dev
```

---

## Testing

```bash
# Legacy + core backend suite (offline deterministic provider mode)
LLM_PROVIDER=mock PRUNE_ENABLED=false python -m pytest -q --ignore=backend/tests/test_prune_integration.py

# Production multi-tenant security & isolation suite
python -m pytest backend/tests/test_saas_multi_tenant.py -v

# Frontend TypeScript check + Vite build + lint
npm --prefix frontend run build
npm --prefix frontend run lint
```

---

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System boundaries, multi-tenant data model, Context Pack, and real-time sync architecture.
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Supabase, Render, and Vercel step-by-step production deployment guide.
- [SECURITY.md](./SECURITY.md) — Threat model, JWT verification, RBAC matrix, isolation, and sandbox controls.
- [TEST_REPORT.md](./TEST_REPORT.md) — Recorded automated test & multi-browser Playwright verification results.
- [HANDOFF.md](./HANDOFF.md) — Current implementation status, external prerequisites, and operational checklists.
