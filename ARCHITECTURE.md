# COFRAME — System Architecture

## 1. High-Level Architecture

```
+-------------------------------------------------------------------+
|  React 19 + TypeScript + Vite SPA (Vercel / FastAPI StaticFiles)  |
|  LandingPage | AuthPage | Onboarding | Dashboard | Workspace      |
|  supabaseAuth.ts (GoTrue JWT + Refresh) | apiFetch | WebSocket    |
+---------------------------------+---------------------------------+
                                  | HTTPS REST + WSS/WS (?token=jwt)
                                  v
+-------------------------------------------------------------------+
|  FastAPI Backend (Render / Uvicorn ASGI)                          |
|  backend/app/core/config.py (demo vs production readiness)        |
|  backend/app/api/auth.py (HS256/RS256/ES256 JWT + RBAC guards)    |
|  backend/app/core/rate_limit.py (sliding-window limiter)          |
|  Routes: auth | teams | projects | proposals | chat | agents |    |
|          prd | requirements | approvals | expenses | github       |
+---------------------------------+---------------------------------+
                                  | SQLAlchemy 2.0 + CAS Transactions
          +-----------------------+-----------------------+
          v                                               v
+-------------------------------+         +-------------------------+
| PostgreSQL (Supabase + RLS)   |         | AI Collaboration Engine |
| supabase/migrations/          |         | pack_builder / retrieval|
| 20261219_production_saas...   |         | NOVA + PIXEL + Review   |
+-------------------------------+         +-------------------------+
```

---

## 2. Operating Modes

Implemented in [`backend/app/core/config.py`](./backend/app/core/config.py):

- **`COFRAME_MODE=demo`** (only when `ALLOW_DEMO_MODE=true` and not in hosted production overrides):
  - Seeds the baseline `demo-ledgerflow` workspace (`Alex` and `Maya` identities).
  - Enables `/api/demo/reset` and `/api/demo/load-scenario`.
- **`COFRAME_MODE=production`** (enforced on hosted Render/Vercel deployments unless explicitly overridden):
  - Disables demo reset/join bypasses (`403` / `404`).
  - Requires verified Supabase JWT tokens on all private REST endpoints and WebSocket handshakes.
  - Exposes readiness checks on `GET /api/config` and `GET /api/setup-status` without leaking secret keys.

---

## 3. Multi-Tenant Data Model

Defined in [`backend/app/db/models.py`](./backend/app/db/models.py) and PostgreSQL migration [`supabase/migrations/20261219_production_saas_multi_tenant.sql`](./supabase/migrations/20261219_production_saas_multi_tenant.sql):

| Table | Purpose |
| :--- | :--- |
| `user_profiles` | Supabase user identity mirror (`email`, `full_name`, `display_name`, `job_title`, preferences) |
| `teams` | Multi-tenant organizations (`name`, `slug`, `description`, `created_by`, `archived_at`) |
| `team_memberships` | Unique `(team_id, user_id)` with `role` (`owner`, `admin`, `member`, `viewer`) |
| `team_invitations` | Expiring invite tokens with target email, role, status (`pending`/`accepted`/`declined`/`revoked`) |
| `projects` | Team-scoped projects (`team_id`, `problem_statement`, `target_users`, `product_goals`, `template_key`, versions) |
| `agent_configurations` | Per-project NOVA & PIXEL settings (`enabled`, `persona_prompt`, `model_override`, `temperature`) |
| `project_contexts` | Persistent shared memory (`confirmed_decisions`, `rejected_decisions`, `conversation_summary`) |
| `artifacts` & `artifact_versions` | Multi-format artifacts (`prd`, `spec`, `user_stories`, `design_description`, `code`, `ui_prototype`, `product_plan`) with version history & restore |
| `proposals` & `decisions` | AI/human proposals, provenance, `decided_by_user_id`, `decided_at`, atomic audit trail |
| `conversations` & `chat_messages` | Persistent team/agent threads with server-resolved participant IDs |
| `notifications` & `events` | In-app notifications and sequence-ordered audit event log for WebSocket reconnect recovery |

PostgreSQL RLS helper functions (`coframe_is_team_member`, `coframe_can_access_project`) enforce tenant boundaries at the DB layer alongside FastAPI application RBAC.

---

## 4. Shared Project Memory & Agent Grounding

- [`backend/app/context/pack_builder.py`](./backend/app/context/pack_builder.py) constructs an immutable **Context Pack** separating authoritative state (`project_overview`, approved requirements, canonical artifacts, `approved` + `confirmed` decisions, `rejected_decisions`) from advisory state (`draft` requirements, `open_proposals`, `conversation_summary`).
- [`backend/app/agents/chat_service.py`](./backend/app/agents/chat_service.py):
  - Distills older conversation turns into `project_contexts.conversation_summary` when threads exceed 20 messages.
  - Dynamically constructs project-specific prompts and fallbacks grounded in `ProjectModel` metadata, `AgentConfigurationModel`, and `ProjectContextModel` rather than hardcoded LedgerFlow prompts when working on custom user projects.
- [`backend/app/proposals/apply.py`](./backend/app/proposals/apply.py):
  - Executes compare-and-swap (CAS) optimistic locking across proposal approvals and syncs approved changes to `ProjectContextModel` and versioned `ArtifactModel` records atomically.

---

## 5. Real-Time Collaboration & Reconnect Recovery

- [`backend/app/main.py`](./backend/app/main.py) validates `?token=<jwt>` + team/project membership via `verify_websocket_access` before accepting any WebSocket frame (`code=4003` close on rejection).
- [`backend/app/websocket/manager.py`](./backend/app/websocket/manager.py) stamps unique `event_id` and `ts_ms` values on every broadcast and resolves real user display names into `PRESENCE_UPDATE`.
- [`frontend/src/hooks/useRealtimeState.ts`](./frontend/src/hooks/useRealtimeState.ts) deduplicates broadcasts via a bounded `Set`, reconnects automatically with backoff, and fetches missed events via `GET /api/projects/{project_id}/events?since_sequence_no=...`.
