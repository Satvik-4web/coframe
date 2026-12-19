# COFRAME — Verification & Test Report

**Test Date:** 2026-12-19  
**Branch:** `feat/production-saas-upgrade`  

---

## 1. Automated Backend Suites (Pytest)

| Suite | Command / Conditions | Result | Notes |
| :--- | :--- | :--- | :--- |
| Core + LedgerFlow Suite | `LLM_PROVIDER=mock PRUNE_ENABLED=false python -m pytest -q --ignore=backend/tests/test_prune_integration.py` | **181 / 181 PASSED** | Zero regressions across all existing demo workflows, governance permissions, CAS concurrency, selective staleness, context recovery, MCP, GitHub integration, and direct PRD endpoints. |
| Prune Seatbelt Suite | `LLM_PROVIDER=mock PRUNE_ENABLED=true python -m pytest backend/tests/test_prune_integration.py -q` | **6 / 6 PASSED** | Verified Ed25519 receipts, exact prompt caching, and injection Shield. |
| Production Multi-Tenant SaaS Suite | `python -m pytest backend/tests/test_saas_multi_tenant.py -v` | **2 / 2 TEST MODULES PASSED** | Covers all scenarios listed below under local Production Mode with HS256-minted test JWTs & SQLite StaticPool DB. |

### Scenarios Verified in `test_saas_multi_tenant.py`
- Unauthenticated `401` rejection on `/api/auth/me`, `/api/teams`, `/api/projects`, `/api/projects/*/state`.
- Production mode rejects `/api/demo/reset` and `/api/projects/demo-ledgerflow/join` with `403`.
- Expired (`-60s`) and wrong-secret tampered JWT rejection (`401`); valid HS256 JWT profile provisioning (`200`).
- Team creation (`owner`), invitations (`member`, `viewer`), mismatched-email acceptance blocked (`403`), valid invite acceptance.
- Dynamic non-LedgerFlow project creation (`HealthPulse Triage`), isolated project context (`HealthPulse Triage` responses with zero `LedgerFlow` leakage).
- Server-enforced sender attribution ignoring spoofed `sender_id` in request bodies.
- RBAC enforcement (`viewer` blocked on chat/edits with `403`; `member` blocked on team deletion & high-impact approval with `403`; `owner` allowed; duplicate approval rejected with `409`).
- Cross-team isolation: Team B user rejected with `403` across Team A details, state, proposals, artifacts, conversations, GitHub status, and WebSocket handshake (`WebSocketDisconnect` close `4003`).
- Artifact versioning (`create` v1 -> `patch` v2 -> `restore` v1 as v3) and `ProjectContextModel` tracking confirmed + rejected decisions.

---

## 2. Frontend Build & Static Checks

| Check | Command | Result |
| :--- | :--- | :--- |
| TypeScript + Production Bundle | `npm --prefix frontend run build` | **PASSED (`tsc -b && vite build`, 0 errors)** |
| Linter (`oxlint`) | `npm --prefix frontend run lint` | **PASSED (0 errors; 214 non-blocking unused-import/hook warnings across 76 files)** |

---

## 3. End-to-End Multi-Browser Playwright Verification (`pw_saas_e2e.py`)

Executed against live FastAPI + built Vite bundle served on `http://127.0.0.1:8099` with `COFRAME_MODE=production` and file-backed SQLite persistence across real server restarts:

1. **Public Landing & Auth UI**: Unauthenticated visitor sees Landing Page without Local Demo button; navigates cleanly to Sign In / Sign Up / Reset forms (`PASS`).
2. **Onboarding -> Team & Custom Project**: User Alice (`alice@apex.io`) creates `Apex Health Team` and custom project `PulseCare Intake` (`PASS`).
3. **Two-User Invitation Flow**: Alice invites `bob@apex.io` in Team Settings; Bob accepts `?invite=<token>` in a second independent browser context and opens `PulseCare Intake` (`PASS`).
4. **Live WebSocket Collaboration & NOVA Proposal Sync**: Alice sends chat prompt in `PulseCare Intake`; Bob sees Alice's message AND NOVA's `PulseCare Intake`-grounded reply sync over live WebSocket (`PASS`).
5. **Artifacts & Sandboxed Preview**: Alice creates HTML prototype artifact and verifies `<iframe sandbox="allow-scripts">` isolation preview (`PASS`).
6. **Cross-Team Team B Isolation**: Mallory (`mallory@beta.io`) creates separate team/project and receives `[403, 403]` on direct API attempts against Alice's project and team (`PASS`).
7. **Backend Restart Persistence**: Terminated `uvicorn`, restarted fresh backend process on the same DB file, reloaded browser, verified `PulseCare Intake` and `Nurse Triage Queue Screen` artifact persisted intact (`PASS`).

---

## 4. Untested / Pending External Production Environments

The following items require external live credentials not present in the local workspace and are **not yet tested against hosted cloud instances**:
- Live **Supabase Cloud** email signup/confirmation SMTP delivery & Google OAuth browser callback redirect.
- Live **PostgreSQL** (`psycopg[binary]`) connection & RLS migration execution on hosted Supabase.
- Live **Render** + **Vercel** hosted production HTTPS/WSS deployment.
- Real live AI API calls against external LLM keys during offline mock runs (`LLM_PROVIDER=mock` used for automated regression/E2E runs; existing `test_live_llm.py` unit suite passed 12/12).
