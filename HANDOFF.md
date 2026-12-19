# COFRAME — Engineering Handoff

## 1. Repository & Branch Status
- **Local Workspace Path**: `d:\Bios Hackathon`
- **Active Development Branch**: `feat/production-saas-upgrade` (branched from `main` at `35454cf`)
- **Remote GitHub Repo**: `https://github.com/Satvik-4web/coframe`

---

## 2. What Was Implemented

### Backend (FastAPI + SQLAlchemy + Multi-Tenant Security)
- Added runtime configuration & mode separation (`COFRAME_MODE=demo|production`) in `backend/app/core/config.py` and sliding-window rate limiter in `backend/app/core/rate_limit.py`.
- Implemented zero-extra-dep Supabase JWT authentication (`HS256` / `RS256` / `ES256` JWKS + `/auth/v1/user` verification), `AuthContext`, `ROLE_PERMISSIONS`, `require_team_access`, `require_project_access`, and `verify_websocket_access` in `backend/app/api/auth.py`.
- Extended ORM models (`UserProfileModel`, `TeamModel`, `TeamMembershipModel`, `TeamInvitationModel`, `AgentConfigurationModel`, `ProjectContextModel`, `ArtifactModel`, `ArtifactVersionModel`, `NotificationModel`) and PostgreSQL migration `supabase/migrations/20261219_production_saas_multi_tenant.sql`.
- Added SaaS endpoints (`/config`, `/auth/*`, `/teams/*`, `/invitations/*`, `/projects/*`, `/projects/*/agents/config*`, `/projects/*/artifacts*`) and secured all existing routes (`proposals`, `requirements`, `approvals`, `delegations`, `expenses`, `events`, `observer_summary`, `resources`, `github`, `agents`, `chat`, `prd`, `pixel_builder`, `mcp`, `prune`) + WebSockets.
- Upgraded project-specific NOVA/PIXEL prompts, conversation summarization, confirmed/rejected decision tracking, and atomic artifact syncing across `chat_service.py`, `pack_builder.py`, `apply.py`, and `prd.py`.

### Frontend (React + TypeScript + Tailwind SaaS UI)
- Created `frontend/src/lib/supabaseAuth.ts`, `frontend/src/lib/permissions.ts`, upgraded `frontend/src/lib/api.ts` (`apiFetch` with automatic token attachment & refresh), and upgraded `frontend/src/hooks/useRealtimeState.ts` (authenticated WebSockets + reconnect event catch-up).
- Built complete SaaS views in `frontend/src/components/saas/`:
  - `LandingPage.tsx`, `AuthPage.tsx`, `OnboardingFlow.tsx`, `InviteAcceptView.tsx`, `ProjectDashboard.tsx`, `CreateProjectModal.tsx`, `ArtifactsManagerView.tsx`, `AgentConfigPanel.tsx`, `TeamSettingsView.tsx`, `AccountSettingsView.tsx`.
- Replaced 88 hardcoded `demo-ledgerflow` / `alex` assumptions across workspace components with dynamic project IDs and permission helpers while preserving full LedgerFlow Local Demo Mode.

---

## 3. External Prerequisites Before Going Live

1. **Supabase**: Run `supabase/migrations/20261219_production_saas_multi_tenant.sql`, set Auth URL redirects, and collect `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, and PostgreSQL `DATABASE_URL`.
2. **Render**: Connect repo with `render.yaml` and fill environment variables (`COFRAME_MODE=production`, `ALLOW_DEMO_MODE=false`, `REQUIRE_PERSISTENT_DB=true`, Supabase + AI keys).
3. **Vercel**: Configure `VITE_API_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.
4. **Git Push / Package Install Approval**: Changes are staged locally on branch `feat/production-saas-upgrade`; review diffs and approve `git push` + Render/Vercel deploys when ready.
