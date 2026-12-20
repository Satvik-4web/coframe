"""
Authentication, Runtime Configuration, Profile, and Notification Routes.
"""

import logging
from typing import Any, Dict, Optional
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.api.auth import (
    AuthContext,
    require_authenticated_user,
    upsert_user_profile_from_claims,
    verify_supabase_jwt,
)
from backend.app.core.config import (
    get_public_runtime_config,
    get_supabase_url,
    get_supabase_anon_key,
)
from backend.app.core.rate_limit import enforce_rate_limit
from backend.app.db.database import get_db
from backend.app.db.models import (
    NotificationModel,
    TeamInvitationModel,
    TeamMembershipModel,
    TeamModel,
    UserProfileModel,
    utcnow_str,
)

logger = logging.getLogger("coframe.routes.auth")
router = APIRouter(tags=["auth"])


class AuthCredentialsRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=256)
    full_name: Optional[str] = Field(None, max_length=128)


class EmailRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    redirect_to: Optional[str] = None


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(..., min_length=10)


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(None, max_length=128)
    display_name: Optional[str] = Field(None, max_length=64)
    job_title: Optional[str] = Field(None, max_length=128)
    avatar_url: Optional[str] = Field(None, max_length=512)
    onboarding_completed: Optional[bool] = None
    preferences: Optional[Dict[str, Any]] = None


def _require_supabase_client_config() -> tuple[str, str]:
    url = get_supabase_url()
    anon = get_supabase_anon_key()
    if not url or not anon:
        raise HTTPException(
            status_code=503,
            detail="Supabase Authentication is not configured on this server. Set SUPABASE_URL and SUPABASE_ANON_KEY.",
        )
    return url, anon


def _serialize_profile(p: UserProfileModel) -> Dict[str, Any]:
    return {
        "id": p.id,
        "email": p.email,
        "full_name": p.full_name,
        "display_name": p.display_name,
        "avatar_url": p.avatar_url,
        "job_title": p.job_title,
        "onboarding_completed": p.onboarding_completed,
        "preferences": p.preferences or {},
        "created_at": p.created_at,
        "updated_at": p.updated_at,
    }


@router.get("/config")
def get_runtime_config():
    """Returns safe public runtime mode & auth configuration (never exposes secrets)."""
    return get_public_runtime_config()


@router.post("/auth/signup")
async def auth_signup(request: Request, body: AuthCredentialsRequest, db: Session = Depends(get_db)):
    enforce_rate_limit(request, "auth_signup", limit=15, window_seconds=60)
    url, anon = _require_supabase_client_config()
    payload: Dict[str, Any] = {
        "email": body.email.strip().lower(),
        "password": body.password,
    }
    if body.full_name:
        payload["data"] = {
            "full_name": body.full_name.strip(),
            "display_name": body.full_name.strip()[:64],
        }
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            f"{url}/auth/v1/signup",
            headers={"apikey": anon, "Content-Type": "application/json"},
            json=payload,
        )
    data = resp.json() if resp.content else {}
    if resp.status_code >= 400:
        raise HTTPException(status_code=resp.status_code, detail=data.get("msg") or data.get("error_description") or data.get("message") or "Registration failed.")

    user_obj = data.get("user") or (data if data.get("id") else None)
    if user_obj and user_obj.get("id"):
        upsert_user_profile_from_claims(
            db,
            {
                "sub": user_obj["id"],
                "email": user_obj.get("email") or body.email.strip().lower(),
                "user_metadata": user_obj.get("user_metadata") or payload.get("data") or {},
            },
        )
    return {
        "access_token": data.get("access_token"),
        "refresh_token": data.get("refresh_token"),
        "expires_in": data.get("expires_in"),
        "token_type": data.get("token_type"),
        "user": user_obj,
        "requires_email_confirmation": not bool(data.get("access_token")),
    }


@router.post("/auth/login")
async def auth_login(request: Request, body: AuthCredentialsRequest, db: Session = Depends(get_db)):
    enforce_rate_limit(request, "auth_login", limit=25, window_seconds=60)
    url, anon = _require_supabase_client_config()
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            f"{url}/auth/v1/token?grant_type=password",
            headers={"apikey": anon, "Content-Type": "application/json"},
            json={"email": body.email.strip().lower(), "password": body.password},
        )
    data = resp.json() if resp.content else {}
    if resp.status_code >= 400:
        raise HTTPException(status_code=401, detail=data.get("error_description") or data.get("msg") or "Invalid email or password.")

    user_obj = data.get("user") or {}
    if user_obj.get("id"):
        upsert_user_profile_from_claims(
            db,
            {
                "sub": user_obj["id"],
                "email": user_obj.get("email") or body.email.strip().lower(),
                "user_metadata": user_obj.get("user_metadata") or {},
            },
        )
    return {
        "access_token": data.get("access_token"),
        "refresh_token": data.get("refresh_token"),
        "expires_in": data.get("expires_in"),
        "token_type": data.get("token_type"),
        "user": user_obj,
    }


@router.post("/auth/refresh")
async def auth_refresh(request: Request, body: RefreshTokenRequest):
    enforce_rate_limit(request, "auth_refresh", limit=40, window_seconds=60)
    url, anon = _require_supabase_client_config()
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            f"{url}/auth/v1/token?grant_type=refresh_token",
            headers={"apikey": anon, "Content-Type": "application/json"},
            json={"refresh_token": body.refresh_token},
        )
    data = resp.json() if resp.content else {}
    if resp.status_code >= 400:
        raise HTTPException(status_code=401, detail=data.get("error_description") or "Session refresh failed.")
    return {
        "access_token": data.get("access_token"),
        "refresh_token": data.get("refresh_token"),
        "expires_in": data.get("expires_in"),
        "token_type": data.get("token_type"),
        "user": data.get("user"),
    }


@router.post("/auth/recover")
async def auth_recover_password(request: Request, body: EmailRequest):
    enforce_rate_limit(request, "auth_recover", limit=10, window_seconds=60)
    url, anon = _require_supabase_client_config()
    payload: Dict[str, Any] = {"email": body.email.strip().lower()}
    if body.redirect_to:
        payload["redirect_to"] = body.redirect_to
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            f"{url}/auth/v1/recover",
            headers={"apikey": anon, "Content-Type": "application/json"},
            json=payload,
        )
    if resp.status_code >= 400:
        data = resp.json() if resp.content else {}
        raise HTTPException(status_code=resp.status_code, detail=data.get("msg") or "Failed to send recovery email.")
    return {"status": "ok", "message": "Password recovery email sent if the account exists."}


@router.post("/auth/resend-verification")
async def auth_resend_verification(request: Request, body: EmailRequest):
    enforce_rate_limit(request, "auth_resend", limit=10, window_seconds=60)
    url, anon = _require_supabase_client_config()
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            f"{url}/auth/v1/resend",
            headers={"apikey": anon, "Content-Type": "application/json"},
            json={"type": "signup", "email": body.email.strip().lower()},
        )
    if resp.status_code >= 400:
        data = resp.json() if resp.content else {}
        raise HTTPException(status_code=resp.status_code, detail=data.get("msg") or "Unable to resend confirmation email.")
    return {"status": "ok", "message": "Verification email sent."}


@router.post("/auth/logout")
async def auth_logout(request: Request):
    url = get_supabase_url()
    anon = get_supabase_anon_key()
    auth_header = request.headers.get("Authorization", "")
    if url and anon and auth_header.startswith("Bearer "):
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                await client.post(
                    f"{url}/auth/v1/logout",
                    headers={"apikey": anon, "Authorization": auth_header},
                )
        except Exception:
            pass
    return {"status": "ok"}


@router.get("/auth/me")
def get_me(
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    profile = db.query(UserProfileModel).filter(UserProfileModel.id == user.user_id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")

    memberships = (
        db.query(TeamMembershipModel, TeamModel)
        .join(TeamModel, TeamMembershipModel.team_id == TeamModel.id)
        .filter(TeamMembershipModel.user_id == user.user_id, TeamModel.archived_at.is_(None))
        .all()
    )
    teams = [
        {
            "id": team.id,
            "name": team.name,
            "slug": team.slug,
            "description": team.description,
            "role": tm.role,
            "joined_at": tm.joined_at,
        }
        for tm, team in memberships
    ]

    pending_invites = (
        db.query(TeamInvitationModel, TeamModel)
        .join(TeamModel, TeamInvitationModel.team_id == TeamModel.id)
        .filter(
            TeamInvitationModel.email == profile.email.lower(),
            TeamInvitationModel.status == "pending",
        )
        .all()
    )
    invitations = [
        {
            "id": inv.id,
            "team_id": inv.team_id,
            "team_name": team.name,
            "role": inv.role,
            "token": inv.token,
            "expires_at": inv.expires_at,
            "created_at": inv.created_at,
        }
        for inv, team in pending_invites
    ]

    unread_count = (
        db.query(NotificationModel)
        .filter(NotificationModel.user_id == user.user_id, NotificationModel.is_read.is_(False))
        .count()
    )

    return {
        "profile": _serialize_profile(profile),
        "teams": teams,
        "pending_invitations": invitations,
        "unread_notifications": unread_count,
    }


@router.patch("/auth/profile")
def update_profile(
    body: ProfileUpdateRequest,
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    profile = db.query(UserProfileModel).filter(UserProfileModel.id == user.user_id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")

    if body.full_name is not None:
        profile.full_name = body.full_name.strip()[:128]
    if body.display_name is not None:
        profile.display_name = body.display_name.strip()[:64]
    if body.job_title is not None:
        profile.job_title = body.job_title.strip()[:128]
    if body.avatar_url is not None:
        profile.avatar_url = body.avatar_url.strip()[:512] or None
    if body.onboarding_completed is not None:
        profile.onboarding_completed = body.onboarding_completed
    if body.preferences is not None:
        merged = dict(profile.preferences or {})
        merged.update(body.preferences)
        profile.preferences = merged
    profile.updated_at = utcnow_str()
    db.commit()
    db.refresh(profile)
    return {"profile": _serialize_profile(profile)}


@router.get("/auth/notifications")
def list_notifications(
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(NotificationModel)
        .filter(NotificationModel.user_id == user.user_id)
        .order_by(NotificationModel.created_at.desc())
        .limit(50)
        .all()
    )
    return {
        "notifications": [
            {
                "id": n.id,
                "team_id": n.team_id,
                "project_id": n.project_id,
                "type": n.notification_type,
                "title": n.title,
                "body": n.body,
                "link_tab": n.link_tab,
                "entity_id": n.entity_id,
                "is_read": n.is_read,
                "created_at": n.created_at,
            }
            for n in rows
        ],
        "unread_count": sum(1 for n in rows if not n.is_read),
    }


@router.post("/auth/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: str,
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    notif = (
        db.query(NotificationModel)
        .filter(NotificationModel.id == notif_id, NotificationModel.user_id == user.user_id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_read = True
    db.commit()
    return {"status": "ok"}


@router.post("/auth/notifications/read-all")
def mark_all_notifications_read(
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    (
        db.query(NotificationModel)
        .filter(NotificationModel.user_id == user.user_id, NotificationModel.is_read.is_(False))
        .update({"is_read": True}, synchronize_session=False)
    )
    db.commit()
    return {"status": "ok"}
