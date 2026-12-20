"""
Centralized runtime configuration and mode resolution for COFRAME.

Clearly separates:
- Local Demo Mode (`COFRAME_MODE=demo`): Alex/Maya & LedgerFlow local hackathon demo.
- Production Mode (`COFRAME_MODE=production`): Supabase Auth, multi-tenant teams,
  persistent PostgreSQL, authenticated WebSockets, and strict RBAC.

Never exposes private secrets (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`,
`LLM_API_KEY`, `GITHUB_TOKEN`, etc.) to public API responses or logs.
"""

import os
from typing import Dict, Any, List


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def is_hosted_environment() -> bool:
    """Detects hosted cloud deployments (Render, Vercel production, Fly, Railway)."""
    return (
        bool(os.getenv("RENDER"))
        or os.getenv("VERCEL_ENV") == "production"
        or bool(os.getenv("RAILWAY_ENVIRONMENT"))
        or bool(os.getenv("FLY_APP_NAME"))
    )


def get_coframe_mode() -> str:
    """
    Resolves runtime mode: 'demo' or 'production'.
    In hosted environments without explicit override to 'demo' AND demo flag,
    defaults securely to 'production'.
    """
    explicit = os.getenv("COFRAME_MODE", "").strip().lower()
    if explicit in ("demo", "production"):
        # Never allow local-demo auth bypass in hosted production unless explicitly allowed for showcase
        if explicit == "demo" and is_hosted_environment() and not _env_bool("ALLOW_HOSTED_DEMO", False):
            return "production"
        return explicit
    if is_hosted_environment() and not _env_bool("ALLOW_HOSTED_DEMO", False):
        return "production"
    return "demo"


def is_demo_mode_enabled() -> bool:
    """Whether unauthenticated Alex/Maya local demo bypasses are allowed."""
    mode = get_coframe_mode()
    if mode == "production":
        return False
    return _env_bool("ENABLE_LOCAL_DEMO_MODE", True)


def get_supabase_url() -> str:
    return os.getenv("SUPABASE_URL", "").strip().rstrip("/")


def get_supabase_anon_key() -> str:
    return os.getenv("SUPABASE_ANON_KEY", "").strip()


def get_supabase_jwt_secret() -> str:
    return os.getenv("SUPABASE_JWT_SECRET", "").strip()


def is_supabase_auth_configured() -> bool:
    return bool(get_supabase_url() and get_supabase_anon_key()) or bool(get_supabase_jwt_secret())


def is_google_oauth_enabled() -> bool:
    return _env_bool("ENABLE_GOOGLE_OAUTH", False) and is_supabase_auth_configured()


def get_allowed_cors_origins() -> List[str]:
    raw = os.getenv("CORS_ORIGINS", "").strip()
    if raw:
        return [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5180",
        "http://127.0.0.1:5180",
        "http://localhost:3000",
    ]
    frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
    if frontend_url and frontend_url not in origins:
        origins.append(frontend_url)
    return origins


def validate_production_readiness() -> Dict[str, Any]:
    """
    Checks required configuration for Production Mode.
    Does not expose secret values.
    """
    mode = get_coframe_mode()
    db_url = os.getenv("DATABASE_URL", "").strip()
    is_postgres = db_url.startswith("postgresql") or db_url.startswith("postgres://")
    auth_ok = is_supabase_auth_configured()
    ai_ok = bool(
        os.getenv("LLM_API_KEY", "").strip()
        or os.getenv("GOOGLE_API_KEY", "").strip()
        or os.getenv("GEMINI_API_KEY", "").strip()
        or os.getenv("OPENAI_API_KEY", "").strip()
        or os.getenv("ANTHROPIC_API_KEY", "").strip()
    )

    missing: List[str] = []
    if mode == "production":
        if not auth_ok:
            missing.append("SUPABASE_URL + SUPABASE_ANON_KEY (or SUPABASE_JWT_SECRET)")
        if _env_bool("REQUIRE_PERSISTENT_DB", is_hosted_environment()) and not is_postgres:
            missing.append("DATABASE_URL (PostgreSQL connection string)")

    return {
        "mode": mode,
        "demo_enabled": is_demo_mode_enabled(),
        "auth_configured": auth_ok,
        "persistent_db": is_postgres,
        "ai_configured": ai_ok,
        "ready": len(missing) == 0,
        "missing": missing,
    }


def get_public_runtime_config() -> Dict[str, Any]:
    """Safe public configuration payload returned by GET /api/config."""
    readiness = validate_production_readiness()
    supabase_ok = is_supabase_auth_configured()
    return {
        "mode": readiness["mode"],
        "demo_enabled": readiness["demo_enabled"],
        "supabase_configured": supabase_ok,
        "auth_configured": supabase_ok,
        "auth_provider": "supabase" if supabase_ok else "local_demo",
        "supabase_url": get_supabase_url() if supabase_ok else "",
        "supabase_anon_key": get_supabase_anon_key() if supabase_ok else "",
        "google_oauth_enabled": is_google_oauth_enabled(),
        "ai_provider": os.getenv("LLM_PROVIDER", "gemini"),
        "ai_configured": readiness["ai_configured"],
        "persistent_db": readiness["persistent_db"],
        "production_ready": readiness["ready"],
        "missing_requirements": readiness["missing"] if readiness["mode"] == "production" else [],
    }
