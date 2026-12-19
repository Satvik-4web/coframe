import os
import logging
import asyncio
import json
import time
from typing import Optional
from contextlib import asynccontextmanager
from dotenv import load_dotenv

# Load environment variables from .env
load_dotenv()

# Suppress httpx URL logging to prevent credential exposure in logs
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, Depends
from sqlalchemy.orm import Session
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from backend.app.core.config import (
    get_allowed_cors_origins,
    get_coframe_mode,
    is_demo_mode_enabled,
    validate_production_readiness,
)
from backend.app.api.auth import verify_websocket_access
from backend.app.api.router import api_router, base_router
from backend.app.websocket.manager import ws_manager
from backend.app.db.database import SessionLocal, get_db
from backend.app.db.seed import init_db, reset_demo_database, DEMO_PROJECT_ID
from backend.app.db.models import ProjectModel

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("coframe")


async def reap_stale_sessions_loop(interval_seconds: float = 15.0, timeout_seconds: float = 45.0):
    while True:
        try:
            await asyncio.sleep(interval_seconds)
            for project_id in list(ws_manager.sessions.keys()):
                await ws_manager.reap_stale_sessions(project_id, timeout_seconds=timeout_seconds)
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.warning(f"Error in reap_stale_sessions_loop: {e}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing COFRAME database...")
    init_db()

    mode = get_coframe_mode()
    readiness = validate_production_readiness()
    if mode == "production" and not readiness["ready"]:
        logger.warning(f"Production readiness warning — missing config: {readiness['missing']}")

    # Only seed local demo workspace when explicitly operating in local demo mode
    if is_demo_mode_enabled():
        db = SessionLocal()
        try:
            project = db.query(ProjectModel).filter(ProjectModel.id == DEMO_PROJECT_ID).first()
            if not project:
                logger.info("Demo project not found; seeding baseline...")
                reset_demo_database(db, DEMO_PROJECT_ID)
        finally:
            db.close()

    reaper_task = asyncio.create_task(reap_stale_sessions_loop(interval_seconds=15.0, timeout_seconds=45.0))
    yield
    reaper_task.cancel()
    try:
        await reaper_task
    except asyncio.CancelledError:
        pass
    logger.info("Shutting down COFRAME...")


app = FastAPI(
    title="COFRAME API",
    description="AI-native multiplayer product collaboration platform",
    version="2.0.0",
    lifespan=lifespan,
)

# Strict CORS origins (never '*' with allow_credentials=True)
cors_origins = get_allowed_cors_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API routes (both /api prefixed and base for serverless flexibility)
app.include_router(api_router)
app.include_router(base_router)


@app.get("/health")
@app.get("/api/health")
async def health_check():
    readiness = validate_production_readiness()
    return {
        "status": "online",
        "service": "COFRAME Collaborative Engine",
        "version": "2.0.0",
        "mode": readiness["mode"],
        "demo_enabled": readiness["demo_enabled"],
        "auth_configured": readiness["auth_configured"],
        "persistent_db": readiness["persistent_db"],
        "ai_configured": readiness["ai_configured"],
        "ready": readiness["ready"],
        "demo_project": DEMO_PROJECT_ID if readiness["demo_enabled"] else None,
    }


@app.get("/api/setup-status")
async def setup_status():
    from backend.app.db.database import DATABASE_URL, is_serverless
    readiness = validate_production_readiness()
    durable = readiness["persistent_db"] or (not is_serverless and not DATABASE_URL.startswith("sqlite"))
    return {
        "mode": readiness["mode"],
        "checks": [
            {
                "id": "storage",
                "title": "Persistent PostgreSQL database",
                "ready": readiness["persistent_db"],
                "detail": "PostgreSQL configured." if readiness["persistent_db"] else "Using SQLite storage. Configure DATABASE_URL with Supabase PostgreSQL for durable production.",
            },
            {
                "id": "auth",
                "title": "User authentication (Supabase Auth)",
                "ready": readiness["auth_configured"],
                "detail": "Supabase authentication active." if readiness["auth_configured"] else "Configure SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_JWT_SECRET.",
            },
            {
                "id": "ai",
                "title": "AI provider",
                "ready": readiness["ai_configured"],
                "detail": "Provider credentials configured." if readiness["ai_configured"] else "Add an AI provider key on the server to enable live agent responses.",
            },
            {
                "id": "github",
                "title": "Repository publishing",
                "ready": bool(os.getenv("GITHUB_TOKEN")),
                "detail": "GitHub token configured." if os.getenv("GITHUB_TOKEN") else "Optional: configure GITHUB_TOKEN to publish reviewed PRs.",
            },
        ],
    }


async def _handle_websocket(
    websocket: WebSocket,
    project_id: str,
    identity_key: str,
    session_id: Optional[str] = None,
    db: Optional[Session] = None,
):
    owns_db = db is None
    session_db = SessionLocal() if owns_db else db
    try:
        auth_ctx = verify_websocket_access(websocket, project_id, identity_key, session_db)
        if not auth_ctx:
            await websocket.close(code=4003, reason="Unauthorized project or team access")
            return
    finally:
        if owns_db:
            session_db.close()

    actual_session_id = await ws_manager.connect(
        websocket=websocket,
        project_id=project_id,
        identity_key=auth_ctx.identity_key,
        session_id=session_id,
        role=auth_ctx.role,
        display_name=auth_ctx.display_name,
    )

    try:
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                ws_manager.record_heartbeat(websocket)
                await websocket.send_text("pong")
            else:
                try:
                    msg = json.loads(data)
                    msg_type = msg.get("type", "")
                    if msg_type in ("ping", "HEARTBEAT"):
                        ws_manager.record_heartbeat(websocket)
                        await websocket.send_text(json.dumps({"type": "PONG", "timestamp": time.time()}))
                    elif msg_type == "SET_STATUS":
                        await ws_manager.update_participant_status(
                            project_id=project_id,
                            identity_key=auth_ctx.identity_key,
                            status=msg.get("status", "online"),
                            section_key=msg.get("section_key"),
                            session_id=actual_session_id,
                        )
                    elif msg_type == "SECTION_FOCUS":
                        await ws_manager.update_participant_status(
                            project_id=project_id,
                            identity_key=auth_ctx.identity_key,
                            status="viewing",
                            section_key=msg.get("section_key"),
                            session_id=actual_session_id,
                        )
                    elif msg_type == "SECTION_EDIT_START":
                        await ws_manager.update_participant_status(
                            project_id=project_id,
                            identity_key=auth_ctx.identity_key,
                            status="editing",
                            section_key=msg.get("section_key"),
                            session_id=actual_session_id,
                        )
                    elif msg_type == "SECTION_EDIT_END":
                        await ws_manager.update_participant_status(
                            project_id=project_id,
                            identity_key=auth_ctx.identity_key,
                            status="online",
                            section_key=None,
                            session_id=actual_session_id,
                        )
                except json.JSONDecodeError:
                    ws_manager.record_heartbeat(websocket)
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
        await ws_manager.broadcast_presence(project_id)
    except Exception as e:
        logger.warning(f"WebSocket error: {e}")
        ws_manager.disconnect(websocket)
        await ws_manager.broadcast_presence(project_id)


@app.websocket("/ws/{project_id}/{identity_key}")
async def websocket_endpoint(
    websocket: WebSocket,
    project_id: str,
    identity_key: str,
    session_id: Optional[str] = None,
    db: Session = Depends(get_db),
):
    await _handle_websocket(websocket, project_id, identity_key, session_id, db=db)


@app.websocket("/ws/{project_id}")
async def websocket_project_endpoint(
    websocket: WebSocket,
    project_id: str,
    session_id: Optional[str] = None,
    db: Session = Depends(get_db),
):
    await _handle_websocket(websocket, project_id, "member", session_id, db=db)


# Serve built frontend if exists
frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../frontend/dist"))
if not os.path.exists(frontend_dist):
    for candidate in [
        "/var/task/frontend/dist",
        os.path.abspath("frontend/dist"),
        os.path.abspath("../frontend/dist"),
    ]:
        if os.path.exists(candidate):
            frontend_dist = candidate
            break

if os.path.exists(frontend_dist):
    assets_dir = os.path.join(frontend_dist, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api") or full_path.startswith("ws"):
            raise HTTPException(status_code=404, detail="Not Found")
        target_path = os.path.join(frontend_dist, full_path)
        if full_path and os.path.exists(target_path) and os.path.isfile(target_path):
            return FileResponse(target_path)
        return FileResponse(os.path.join(frontend_dist, "index.html"))
