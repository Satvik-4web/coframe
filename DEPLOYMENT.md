# COFRAME — Production Deployment Guide

Recommended zero-cost / free-tier-compatible stack:
- **Database & Auth**: Supabase (PostgreSQL + Supabase Auth)
- **Backend API & WebSockets**: Render (Web Service)
- **Frontend SPA**: Vercel

---

## 1. Supabase Setup (Database & Authentication)

1. Create a free-tier project at [supabase.com](https://supabase.com).
2. Run migrations in order in the Supabase SQL Editor (or via `psql`):
   1. [`supabase/migrations/20261031_coframe_schema.sql`](./supabase/migrations/20261031_coframe_schema.sql) (if starting from an empty database, or let SQLAlchemy `Base.metadata.create_all` bootstrap base tables first)
   2. [`supabase/migrations/20261219_production_saas_multi_tenant.sql`](./supabase/migrations/20261219_production_saas_multi_tenant.sql)
3. Under **Project Settings → API / JWT Settings**, record:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (keep strictly on Render backend; NEVER put in frontend env)
   - `SUPABASE_JWT_SECRET`
4. Under **Project Settings → Database**, copy the PostgreSQL connection string (`DATABASE_URL`, e.g. Session Pooler `postgresql://...`).
5. Under **Authentication → URL Configuration**:
   - Set **Site URL** to your Vercel production URL (e.g. `https://your-coframe-app.vercel.app`).
   - Add redirect URLs for password recovery and OAuth callbacks (`https://your-coframe-app.vercel.app/**`).
   - Enable Email confirmation / password recovery templates (and optionally Google OAuth provider).

---

## 2. Backend Deployment on Render

[`render.yaml`](./render.yaml) is included in the repository root.

1. Connect `https://github.com/Satvik-4web/coframe` in Render → **New Web Service** (or Blueprint from `render.yaml`).
2. Verify build & start commands:
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path**: `/health`
3. Configure Environment Variables on Render:
   - `COFRAME_MODE=production`
   - `ALLOW_DEMO_MODE=false`
   - `REQUIRE_PERSISTENT_DB=true`
   - `DATABASE_URL=<supabase postgres connection string>`
   - `SUPABASE_URL=<your supabase url>`
   - `SUPABASE_ANON_KEY=<your supabase anon key>`
   - `SUPABASE_SERVICE_ROLE_KEY=<your supabase service role key>`
   - `SUPABASE_JWT_SECRET=<your supabase jwt secret>`
   - `FRONTEND_URL=https://your-coframe-app.vercel.app`
   - `CORS_ORIGINS=https://your-coframe-app.vercel.app`
   - `LLM_PROVIDER=gemini` (or `openai` / `anthropic`)
   - `GOOGLE_API_KEY=<your provider key>` (or `LLM_API_KEY`)
4. Verify live health endpoint:
   - `GET https://<your-render-service>.onrender.com/health` → `{"status": "ok"}`
   - `GET https://<your-render-service>.onrender.com/api/config` → verify `"mode": "production"`, `"demo_enabled": false`, `"supabase_configured": true`, `"persistent_db": true`, `"production_ready": true`.

---

## 3. Frontend Deployment on Vercel

1. Import the repository in Vercel with **Root Directory** set to `.` (uses root [`vercel.json`](./vercel.json)) OR set **Root Directory** to `frontend` (`npm run build`, output `dist`).
   - **Important for Split Hosting (Vercel + Render)**: When hosting FastAPI + WebSockets on Render, set these environment variables in Vercel Project Settings:
     - `VITE_API_URL=https://<your-render-service>.onrender.com`
     - `VITE_SUPABASE_URL=<your supabase url>`
     - `VITE_SUPABASE_ANON_KEY=<your supabase anon key>`
2. Notice: When `VITE_API_URL` points to Render, `frontend/src/lib/api.ts` sends all REST requests directly to `https://<your-render-service>.onrender.com/api/*` and `useRealtimeState.ts` opens authenticated WebSockets (`wss://<your-render-service>.onrender.com/ws/...`). Ensure `CORS_ORIGINS` on Render includes the exact Vercel origin without trailing slash.
