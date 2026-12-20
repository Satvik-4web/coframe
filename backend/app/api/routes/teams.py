"""
Multi-Tenant Team Management, Invitations, and Membership RBAC Routes.
"""

import datetime
import re
import secrets
import uuid
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.api.auth import (
    AuthContext,
    ROLE_HIERARCHY,
    require_authenticated_user,
    require_team_access,
)
from backend.app.core.rate_limit import enforce_rate_limit
from backend.app.db.database import get_db
from backend.app.db.models import (
    NotificationModel,
    ProjectModel,
    TeamInvitationModel,
    TeamMembershipModel,
    TeamModel,
    UserProfileModel,
    utcnow_str,
)

router = APIRouter(tags=["teams"])


class CreateTeamRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=128)
    description: str = Field("", max_length=500)


class UpdateTeamRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=128)
    description: Optional[str] = Field(None, max_length=500)
    settings: Optional[Dict[str, Any]] = None


class CreateInvitationRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    role: str = Field("member", pattern="^(admin|member|viewer)$")


class UpdateMemberRoleRequest(BaseModel):
    role: str = Field(..., pattern="^(owner|admin|member|viewer)$")


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower().strip()).strip("-")
    return base or "team"


def _is_expired(iso_str: str) -> bool:
    try:
        dt = datetime.datetime.fromisoformat(iso_str)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt <= datetime.datetime.now(datetime.timezone.utc)
    except Exception:
        return False


def _serialize_team(team: TeamModel, role: str, db: Session) -> Dict[str, Any]:
    member_count = db.query(TeamMembershipModel).filter(TeamMembershipModel.team_id == team.id).count()
    project_count = (
        db.query(ProjectModel)
        .filter(ProjectModel.team_id == team.id, ProjectModel.status != "deleted")
        .count()
    )
    return {
        "id": team.id,
        "name": team.name,
        "slug": team.slug,
        "description": team.description,
        "role": role,
        "member_count": member_count,
        "project_count": project_count,
        "settings": team.settings or {},
        "created_by": team.created_by,
        "created_at": team.created_at,
        "updated_at": team.updated_at,
    }


@router.get("/teams")
def list_my_teams(
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(TeamMembershipModel, TeamModel)
        .join(TeamModel, TeamMembershipModel.team_id == TeamModel.id)
        .filter(TeamMembershipModel.user_id == user.user_id, TeamModel.archived_at.is_(None))
        .order_by(TeamModel.created_at.desc())
        .all()
    )
    return {"teams": [_serialize_team(team, tm.role, db) for tm, team in rows]}


@router.post("/teams")
def create_team(
    body: CreateTeamRequest,
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    clean_name = body.name.strip()
    base_slug = _slugify(clean_name)
    slug = base_slug
    if db.query(TeamModel).filter(TeamModel.slug == slug).first():
        slug = f"{base_slug}-{uuid.uuid4().hex[:5]}"

    now = utcnow_str()
    team = TeamModel(
        id=f"team_{uuid.uuid4().hex[:10]}",
        name=clean_name,
        slug=slug,
        description=body.description.strip(),
        created_by=user.user_id,
        settings={"default_approval_threshold_usd": 500.0},
        created_at=now,
        updated_at=now,
    )
    db.add(team)
    db.flush()

    membership = TeamMembershipModel(
        id=f"tm_{uuid.uuid4().hex[:10]}",
        team_id=team.id,
        user_id=user.user_id,
        role="owner",
        joined_at=now,
        updated_at=now,
    )
    db.add(membership)

    profile = db.query(UserProfileModel).filter(UserProfileModel.id == user.user_id).first()
    if profile and not profile.onboarding_completed:
        profile.onboarding_completed = True
        profile.updated_at = now

    db.commit()
    db.refresh(team)
    return {"team": _serialize_team(team, "owner", db)}


@router.get("/teams/{team_id}")
def get_team_details(
    team_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx, membership = require_team_access(request, team_id, db, permission="view")
    team = db.query(TeamModel).filter(TeamModel.id == team_id, TeamModel.archived_at.is_(None)).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    member_rows = (
        db.query(TeamMembershipModel, UserProfileModel)
        .join(UserProfileModel, TeamMembershipModel.user_id == UserProfileModel.id)
        .filter(TeamMembershipModel.team_id == team_id)
        .order_by(TeamMembershipModel.joined_at.asc())
        .all()
    )
    members = [
        {
            "id": tm.id,
            "user_id": prof.id,
            "email": prof.email,
            "full_name": prof.full_name,
            "display_name": prof.display_name,
            "avatar_url": prof.avatar_url,
            "job_title": prof.job_title,
            "role": tm.role,
            "joined_at": tm.joined_at,
        }
        for tm, prof in member_rows
    ]

    invitations = []
    if membership.role in ("owner", "admin"):
        inv_rows = (
            db.query(TeamInvitationModel)
            .filter(TeamInvitationModel.team_id == team_id, TeamInvitationModel.status == "pending")
            .order_by(TeamInvitationModel.created_at.desc())
            .all()
        )
        invitations = [
            {
                "id": inv.id,
                "email": inv.email,
                "role": inv.role,
                "status": "expired" if _is_expired(inv.expires_at) else inv.status,
                "token": inv.token,
                "expires_at": inv.expires_at,
                "created_at": inv.created_at,
            }
            for inv in inv_rows
        ]

    projects = (
        db.query(ProjectModel)
        .filter(ProjectModel.team_id == team_id)
        .order_by(ProjectModel.updated_at.desc())
        .all()
    )

    return {
        "team": _serialize_team(team, membership.role, db),
        "members": members,
        "invitations": invitations,
        "projects": [
            {
                "id": p.id,
                "team_id": p.team_id,
                "name": p.name,
                "description": p.description,
                "status": p.status,
                "template_key": p.template_key,
                "selected_agents": p.selected_agents or ["nova", "pixel"],
                "context_version": p.context_version,
                "artifact_version": p.artifact_version,
                "updated_at": p.updated_at,
                "created_at": p.created_at,
            }
            for p in projects
        ],
    }


@router.patch("/teams/{team_id}")
def update_team(
    team_id: str,
    body: UpdateTeamRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx, membership = require_team_access(request, team_id, db, permission="team:edit")
    team = db.query(TeamModel).filter(TeamModel.id == team_id, TeamModel.archived_at.is_(None)).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    if body.name is not None:
        team.name = body.name.strip()
    if body.description is not None:
        team.description = body.description.strip()
    if body.settings is not None:
        merged = dict(team.settings or {})
        merged.update(body.settings)
        team.settings = merged
    team.updated_at = utcnow_str()
    db.commit()
    db.refresh(team)
    return {"team": _serialize_team(team, membership.role, db)}


@router.delete("/teams/{team_id}")
def delete_team(
    team_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    require_team_access(request, team_id, db, permission="team:delete")
    team = db.query(TeamModel).filter(TeamModel.id == team_id, TeamModel.archived_at.is_(None)).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    team.archived_at = utcnow_str()
    team.updated_at = utcnow_str()
    db.commit()
    return {"status": "archived", "team_id": team_id}


@router.post("/teams/{team_id}/invitations")
def create_invitation(
    team_id: str,
    body: CreateInvitationRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx, _ = require_team_access(request, team_id, db, permission="team:invite")
    enforce_rate_limit(request, "team_invite", limit=20, window_seconds=300, subject_id=ctx.user_id)

    team = db.query(TeamModel).filter(TeamModel.id == team_id, TeamModel.archived_at.is_(None)).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    email = body.email.strip().lower()
    existing_user = db.query(UserProfileModel).filter(UserProfileModel.email == email).first()
    if existing_user:
        already_member = (
            db.query(TeamMembershipModel)
            .filter(TeamMembershipModel.team_id == team_id, TeamMembershipModel.user_id == existing_user.id)
            .first()
        )
        if already_member:
            raise HTTPException(status_code=400, detail=f"{email} is already a member of this team.")

    # Revoke older pending invites to the same email for this team
    (
        db.query(TeamInvitationModel)
        .filter(
            TeamInvitationModel.team_id == team_id,
            TeamInvitationModel.email == email,
            TeamInvitationModel.status == "pending",
        )
        .update({"status": "revoked"}, synchronize_session=False)
    )

    expires_at = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)).isoformat()
    token = secrets.token_urlsafe(24)
    invite = TeamInvitationModel(
        id=f"inv_{uuid.uuid4().hex[:10]}",
        team_id=team_id,
        email=email,
        role=body.role,
        token=token,
        invited_by=ctx.user_id,
        status="pending",
        expires_at=expires_at,
        created_at=utcnow_str(),
    )
    db.add(invite)

    if existing_user:
        db.add(
            NotificationModel(
                user_id=existing_user.id,
                team_id=team_id,
                notification_type="team_invitation",
                title=f"Invited to join {team.name}",
                body=f"{ctx.display_name} invited you to collaborate as {body.role}.",
                link_tab="team_settings",
                entity_id=token,
            )
        )

    db.commit()
    db.refresh(invite)
    return {
        "invitation": {
            "id": invite.id,
            "team_id": invite.team_id,
            "team_name": team.name,
            "email": invite.email,
            "role": invite.role,
            "token": invite.token,
            "status": invite.status,
            "expires_at": invite.expires_at,
            "created_at": invite.created_at,
            "invite_path": f"/invite?token={invite.token}",
        }
    }


@router.get("/invitations/pending")
def list_pending_invitations(
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    if not user.email:
        return {"invitations": []}
    rows = (
        db.query(TeamInvitationModel, TeamModel)
        .join(TeamModel, TeamInvitationModel.team_id == TeamModel.id)
        .filter(
            TeamInvitationModel.email == user.email.lower(),
            TeamInvitationModel.status == "pending",
            TeamModel.archived_at.is_(None),
        )
        .order_by(TeamInvitationModel.created_at.desc())
        .all()
    )
    result = []
    for inv, team in rows:
        if _is_expired(inv.expires_at):
            inv.status = "expired"
            db.commit()
            continue
        result.append(
            {
                "id": inv.id,
                "team_id": inv.team_id,
                "team_name": team.name,
                "email": inv.email,
                "role": inv.role,
                "token": inv.token,
                "expires_at": inv.expires_at,
                "created_at": inv.created_at,
            }
        )
    return {"invitations": result}


@router.get("/invitations/{token}")
def inspect_invitation(
    token: str,
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    inv = db.query(TeamInvitationModel).filter(TeamInvitationModel.token == token).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found.")
    team = db.query(TeamModel).filter(TeamModel.id == inv.team_id).first()
    if not team or team.archived_at:
        raise HTTPException(status_code=404, detail="Team is no longer active.")
    status = "expired" if inv.status == "pending" and _is_expired(inv.expires_at) else inv.status
    return {
        "invitation": {
            "id": inv.id,
            "team_id": inv.team_id,
            "team_name": team.name,
            "email": inv.email,
            "role": inv.role,
            "status": status,
            "expires_at": inv.expires_at,
            "email_matches_caller": bool(user.email and user.email.lower() == inv.email.lower()),
        }
    }


@router.post("/invitations/{token}/accept")
def accept_invitation(
    token: str,
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    inv = db.query(TeamInvitationModel).filter(TeamInvitationModel.token == token).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found.")
    if inv.status != "pending":
        raise HTTPException(status_code=400, detail=f"Invitation has already been {inv.status}.")
    if _is_expired(inv.expires_at):
        inv.status = "expired"
        db.commit()
        raise HTTPException(status_code=400, detail="Invitation has expired.")
    if not user.email or user.email.lower() != inv.email.lower():
        raise HTTPException(
            status_code=403,
            detail=f"This invitation was issued to {inv.email}, which does not match your signed-in account ({user.email}).",
        )

    team = db.query(TeamModel).filter(TeamModel.id == inv.team_id, TeamModel.archived_at.is_(None)).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found.")

    now = utcnow_str()
    existing = (
        db.query(TeamMembershipModel)
        .filter(TeamMembershipModel.team_id == inv.team_id, TeamMembershipModel.user_id == user.user_id)
        .first()
    )
    if not existing:
        db.add(
            TeamMembershipModel(
                id=f"tm_{uuid.uuid4().hex[:10]}",
                team_id=inv.team_id,
                user_id=user.user_id,
                role=inv.role,
                joined_at=now,
                updated_at=now,
            )
        )

    inv.status = "accepted"
    inv.responded_at = now

    profile = db.query(UserProfileModel).filter(UserProfileModel.id == user.user_id).first()
    if profile and not profile.onboarding_completed:
        profile.onboarding_completed = True
        profile.updated_at = now

    db.add(
        NotificationModel(
            user_id=inv.invited_by,
            team_id=team.id,
            notification_type="invitation_accepted",
            title=f"{user.display_name} joined {team.name}",
            body=f"{user.email} accepted your invitation as {inv.role}.",
            link_tab="team_settings",
        )
    )
    db.commit()
    return {"status": "accepted", "team": _serialize_team(team, inv.role, db)}


@router.post("/invitations/{token}/decline")
def decline_invitation(
    token: str,
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    inv = db.query(TeamInvitationModel).filter(TeamInvitationModel.token == token).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found.")
    if not user.email or user.email.lower() != inv.email.lower():
        raise HTTPException(status_code=403, detail="You can only decline invitations addressed to your account.")
    if inv.status != "pending":
        raise HTTPException(status_code=400, detail=f"Invitation is already {inv.status}.")
    inv.status = "declined"
    inv.responded_at = utcnow_str()
    db.commit()
    return {"status": "declined"}


@router.delete("/teams/{team_id}/invitations/{invitation_id}")
def revoke_invitation(
    team_id: str,
    invitation_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    require_team_access(request, team_id, db, permission="team:invite")
    inv = (
        db.query(TeamInvitationModel)
        .filter(TeamInvitationModel.id == invitation_id, TeamInvitationModel.team_id == team_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found.")
    inv.status = "revoked"
    db.commit()
    return {"status": "revoked"}


@router.patch("/teams/{team_id}/members/{member_user_id}")
def update_member_role(
    team_id: str,
    member_user_id: str,
    body: UpdateMemberRoleRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx, caller_tm = require_team_access(request, team_id, db, permission="team:manage_members")
    target_tm = (
        db.query(TeamMembershipModel)
        .filter(TeamMembershipModel.team_id == team_id, TeamMembershipModel.user_id == member_user_id)
        .first()
    )
    if not target_tm:
        raise HTTPException(status_code=404, detail="Team member not found.")

    if (target_tm.role == "owner" or body.role == "owner") and caller_tm.role != "owner":
        raise HTTPException(status_code=403, detail="Only a team Owner can assign or modify Owner roles.")

    if target_tm.role == "owner" and body.role != "owner":
        owner_count = (
            db.query(TeamMembershipModel)
            .filter(TeamMembershipModel.team_id == team_id, TeamMembershipModel.role == "owner")
            .count()
        )
        if owner_count <= 1:
            raise HTTPException(status_code=400, detail="A team must always have at least one Owner.")

    target_tm.role = body.role
    target_tm.updated_at = utcnow_str()
    db.commit()
    return {"status": "updated", "user_id": member_user_id, "role": target_tm.role}


@router.delete("/teams/{team_id}/members/{member_user_id}")
def remove_or_leave_member(
    team_id: str,
    member_user_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx, caller_tm = require_team_access(request, team_id, db, permission="view")
    is_self = member_user_id == ctx.user_id
    if not is_self and caller_tm.role not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Only Owners and Admins can remove other members.")

    target_tm = (
        db.query(TeamMembershipModel)
        .filter(TeamMembershipModel.team_id == team_id, TeamMembershipModel.user_id == member_user_id)
        .first()
    )
    if not target_tm:
        raise HTTPException(status_code=404, detail="Team member not found.")

    if target_tm.role == "owner":
        if caller_tm.role != "owner" and not is_self:
            raise HTTPException(status_code=403, detail="Admins cannot remove a team Owner.")
        owner_count = (
            db.query(TeamMembershipModel)
            .filter(TeamMembershipModel.team_id == team_id, TeamMembershipModel.role == "owner")
            .count()
        )
        if owner_count <= 1:
            raise HTTPException(status_code=400, detail="Cannot remove or leave as the sole Owner. Transfer ownership first.")

    db.delete(target_tm)
    db.commit()
    return {"status": "removed", "user_id": member_user_id}
