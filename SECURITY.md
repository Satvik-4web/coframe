# COFRAME Security & Isolation Verification

## 1. Authentication & Fail-Secure Controls

- **Server-Side JWT Verification (`backend/app/api/auth.py`)**:
  - Verifies Supabase JWTs independently using HMAC-SHA256 (`SUPABASE_JWT_SECRET`), Asymmetric JWKS RS256/ES256 (`SUPABASE_URL/.well-known/jwks.json` via `cryptography`), or Supabase `/auth/v1/user` verification.
  - Enforces `exp` claim expiration checks and authenticates every user into `UserProfileModel`.
  - Never trusts `user_id`, `sender_id`, `decided_by`, or `role` fields supplied in request bodies when an authenticated JWT session is active.
- **No Demo Bypass in Production**:
  - When `COFRAME_MODE=production` (or `ALLOW_DEMO_MODE=false`), `require_project_access` returns HTTP `401` for unauthenticated requests, `/api/demo/reset` and `/api/projects/demo-ledgerflow/join` return `403`, and `LandingPage` hides all Local Demo entry buttons.
- **Secret Protection**:
  - `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, and AI provider API keys stay strictly on the FastAPI backend. `.env` is ignored via `.gitignore`; `.env.example` contains placeholders only.

---

## 2. Multi-Tenant RBAC & Cross-Team Isolation

| Action / Permission | `owner` | `admin` | `member` | `viewer` | Non-Team User |
| :--- | :---: | :---: | :---: | :---: | :---: |
| View team, projects, state, chat, artifacts | Yes | Yes | Yes | Yes | **403 Forbidden** |
| WebSocket subscription (`/ws/{project_id}`) | Yes | Yes | Yes | Yes | **Closed (4003)** |
| Send chat, run AI agents, edit artifacts/reqs | Yes | Yes | Yes | **403** | **403 Forbidden** |
| Create human proposals & review/approve normal items | Yes | Yes | Yes | **403** | **403 Forbidden** |
| Approve/reject high-impact proposals & confirm PRDs | Yes | Yes | **403** | **403** | **403 Forbidden** |
| Configure agents, create/archive projects, invite members | Yes | Yes | **403** | **403** | **403 Forbidden** |
| Manage owners, delete/archive team | Yes | **403** | **403** | **403** | **403 Forbidden** |

- **Sole Owner Guard**: Backend prevents demoting or removing the last remaining `owner` of a team (`400 Bad Request`).
- **Invitation Safety**: `/api/invitations/{token}/accept` verifies email match against the authenticated Supabase account before granting team membership (`403` on mismatched email; expiration timestamp enforced).

---

## 3. Data Integrity, Concurrency & Execution Sandboxing

- **Atomic Proposal Apply & Concurrency (`backend/app/proposals/apply.py`)**:
  - Compare-and-swap (CAS) SQL `UPDATE` statements verify exact section versions and proposal `status == 'pending_review'` inside one transaction, rejecting stale/duplicate approvals with HTTP `409 Conflict`.
- **Untrusted Generated UI Prototype Isolation (`ArtifactsManagerView.tsx`)**:
  - HTML/UI prototype artifacts render strictly inside `<iframe sandbox="allow-scripts">` (explicitly omitting `allow-same-origin`, `allow-forms`, and `allow-top-navigation`), preventing prototype markup from reading localStorage tokens, cookies, API keys, or calling authenticated backend endpoints.
- **Sliding-Window Rate Limiting (`backend/app/core/rate_limit.py`)**:
  - Protects auth endpoints (`/auth/signup`, `/auth/login`, `/auth/recover`, `/auth/resend-verification`) and high-cost endpoints against brute-force or excessive abuse.
- **GitHub Webhook Integrity (`backend/app/api/routes/github.py`)**:
  - Verifies HMAC-SHA256 `X-Hub-Signature-256` and fails securely (`503`) if `GITHUB_WEBHOOK_SECRET` is unset in Production Mode.
