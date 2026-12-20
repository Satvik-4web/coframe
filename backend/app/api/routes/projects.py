"""
Dynamic Multi-Tenant Project Management, Agent Configuration, and Versioned Artifacts Routes.
"""

import re
import uuid
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.api.auth import (
    AuthContext,
    require_authenticated_user,
    require_project_access,
    require_team_access,
)
from backend.app.db.database import get_db
from backend.app.db.models import (
    AgentConfigurationModel,
    AgentRunModel,
    ArtifactModel,
    ArtifactSectionModel,
    ArtifactSectionVersionModel,
    ArtifactVersionModel,
    ConversationModel,
    ConversationParticipantModel,
    ProjectContextModel,
    ProjectMemberModel,
    ProjectModel,
    RequirementModel,
    RequirementVersionModel,
    TeamMembershipModel,
    WorkflowStateModel,
    utcnow_str,
)
from backend.app.db.seed import reset_demo_database
from backend.app.events.logger import log_event
from backend.app.websocket.manager import ws_manager

router = APIRouter(tags=["projects"])


class InitialRequirementInput(BaseModel):
    requirement_key: Optional[str] = None
    title: str = Field(..., min_length=2, max_length=255)
    value: Any


class CreateProjectRequest(BaseModel):
    team_id: str
    name: str = Field(..., min_length=2, max_length=255)
    description: str = Field("", max_length=2000)
    problem_statement: str = Field("", max_length=2000)
    target_users: str = Field("", max_length=1000)
    product_goals: List[str] = Field(default_factory=list)
    project_type: str = Field("saas_product", max_length=64)
    template_key: str = Field("blank", pattern="^(blank|ledgerflow)$")
    selected_agents: List[str] = Field(default_factory=lambda: ["nova", "pixel"])
    approval_threshold_usd: float = Field(500.0, gt=0)
    requirements: List[InitialRequirementInput] = Field(default_factory=list)


class UpdateProjectRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=255)
    description: Optional[str] = Field(None, max_length=2000)
    problem_statement: Optional[str] = Field(None, max_length=2000)
    target_users: Optional[str] = Field(None, max_length=1000)
    product_goals: Optional[List[str]] = None
    selected_agents: Optional[List[str]] = None
    approval_threshold_usd: Optional[float] = Field(None, gt=0)
    status: Optional[str] = Field(None, pattern="^(active|archived)$")


class AgentConfigUpdateRequest(BaseModel):
    enabled: Optional[bool] = None
    display_name: Optional[str] = Field(None, min_length=2, max_length=64)
    role_title: Optional[str] = Field(None, min_length=2, max_length=128)
    persona_prompt: Optional[str] = Field(None, max_length=4000)
    model_override: Optional[str] = Field(None, max_length=128)
    temperature: Optional[float] = Field(None, ge=0.0, le=1.5)
    auto_propose: Optional[bool] = None


class CreateArtifactRequest(BaseModel):
    artifact_type: str = Field(..., pattern="^(prd|spec|user_stories|design_description|code|ui_prototype|product_plan)$")
    title: str = Field(..., min_length=2, max_length=255)
    format: str = Field("markdown", pattern="^(markdown|json|tsx|html)$")
    content: str = Field("")
    structured_data: Dict[str, Any] = Field(default_factory=dict)
    change_summary: str = Field("Initial artifact creation", max_length=500)


class UpdateArtifactRequest(BaseModel):
    title: Optional[str] = Field(None, min_length=2, max_length=255)
    content: Optional[str] = None
    structured_data: Optional[Dict[str, Any]] = None
    status: Optional[str] = Field(None, pattern="^(active|draft|archived)$")
    change_summary: str = Field("Manual artifact update", max_length=500)


def _slugify(val: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", val.lower().strip()).strip("-")
    return s or "project"


def _serialize_project(p: ProjectModel, caller_role: str = "member") -> Dict[str, Any]:
    return {
        "id": p.id,
        "team_id": p.team_id,
        "name": p.name,
        "slug": p.slug,
        "description": p.description or "",
        "problem_statement": p.problem_statement or "",
        "target_users": p.target_users or "",
        "product_goals": p.product_goals or [],
        "project_type": p.project_type or "saas_product",
        "template_key": p.template_key,
        "selected_agents": p.selected_agents or ["nova", "pixel"],
        "approval_threshold_usd": p.approval_threshold_usd or 500.0,
        "status": p.status or "active",
        "created_by": p.created_by,
        "context_version": p.context_version,
        "artifact_version": p.artifact_version,
        "created_at": p.created_at,
        "updated_at": p.updated_at,
        "archived_at": p.archived_at,
        "caller_role": caller_role,
    }


def _seed_project_defaults(
    db: Session,
    project: ProjectModel,
    creator: AuthContext,
    initial_requirements: List[InitialRequirementInput],
):
    now = utcnow_str()
    selected = [a for a in (project.selected_agents or ["nova", "pixel"]) if a in ("nova", "pixel")]
    if not selected:
        selected = ["nova", "pixel"]

    # 1. Agent configurations
    defaults_agents = [
        ("nova", "NOVA", "AI Product Strategist", "Analyze product goals, target users, trade-offs, and draft structured PRDs."),
        ("pixel", "PIXEL", "AI Prototype Engineer", "Translate confirmed requirements into UI specifications, interactive prototypes, and reviewable code proposals."),
    ]
    for aid, dname, rtitle, prompt in defaults_agents:
        db.add(
            AgentConfigurationModel(
                project_id=project.id,
                agent_id=aid,
                enabled=(aid in selected),
                display_name=dname,
                role_title=rtitle,
                persona_prompt=prompt,
                model_override=None,
                temperature=0.2,
                auto_propose=True,
                updated_by=creator.user_id,
                updated_at=now,
            )
        )

    # 2. Project Context / Memory
    db.add(
        ProjectContextModel(
            project_id=project.id,
            product_summary=project.description or project.problem_statement or f"Product workspace for {project.name}",
            confirmed_decisions=[],
            rejected_decisions=[],
            pending_questions=[],
            conversation_summary="",
            updated_at=now,
        )
    )

    # 3. Requirements (custom or dynamic starter keys)
    if initial_requirements:
        req_defs = [
            (
                (r.requirement_key or f"REQ_{i+1}").upper().replace(" ", "_"),
                r.title,
                r.value,
            )
            for i, r in enumerate(initial_requirements)
        ]
    else:
        req_defs = [
            ("REQ_AUDIENCE", "Target Audience", project.target_users or "Primary product users and early adopters"),
            ("REQ_METRICS", "Core Success Metrics", ", ".join(project.product_goals) if project.product_goals else "User activation, retention, and task completion"),
            ("REQ_BRAND", "Brand Voice & Positioning", f"Clear, trustworthy experience tailored for {project.name}"),
            ("REQ_APPROVAL_POLICY", "Approval & Governance Policy", f"Owner/Admin sign-off required for high-impact changes and spend above ${project.approval_threshold_usd:.0f}"),
            ("REQ_ROLES", "Role Permissions", "Team Owner, Admin, Member, and Viewer access controls"),
        ]

    for idx, (rkey, rtitle, rval) in enumerate(req_defs):
        req_id = f"{project.id}-req-{rkey.lower()}-{idx}"
        db.add(
            RequirementModel(
                id=req_id,
                project_id=project.id,
                requirement_key=rkey,
                title=rtitle,
                value=rval,
                version=1,
                status="approved",
                updated_by=creator.user_id,
                updated_at=now,
            )
        )
        db.add(
            RequirementVersionModel(
                id=f"{req_id}-v1",
                project_id=project.id,
                requirement_key=rkey,
                title=rtitle,
                value=rval,
                version=1,
                status="approved",
                updated_by=creator.user_id,
                created_at=now,
            )
        )

    # 4. Canonical Artifact Sections (tailored to THIS project, never hardcoded to LedgerFlow)
    goals_metrics = [
        {"label": g[:32], "value": "Target", "change": "Planned KPI", "trend": "neutral"}
        for g in (project.product_goals or [])[:3]
    ] or [
        {"label": "Core Workflow", "value": "v1 Draft", "change": "Active scope", "trend": "up"},
        {"label": "Requirements", "value": str(len(req_defs)), "change": "Confirmed", "trend": "neutral"},
        {"label": "Open Proposals", "value": "0", "change": "Ready for AI", "trend": "neutral"},
    ]

    sections_data = {
        "product_brief": {
            "target_audience": project.target_users or "Target users to be refined with NOVA",
            "problem": project.problem_statement or project.description or f"Core problem addressed by {project.name}",
            "value_proposition": project.description or f"Collaborative product workspace for {project.name}",
            "approved_decisions": [],
        },
        "hero": {
            "headline": project.name,
            "subheadline": project.description or project.problem_statement or "Define your product direction with NOVA and prototype with PIXEL.",
            "cta_text": "Get Started",
            "secondary_cta": "Explore Specs",
            "badge": f"{project.name} v1.0",
        },
        "dashboard": {
            "title": f"{project.name} Overview",
            "metrics": goals_metrics,
            "categories": [],
        },
        "approval_queue": {
            "title": f"{project.name} Governance & Approvals",
            "policy_note": f"High-impact decisions require Team Owner or Admin approval (threshold ${project.approval_threshold_usd:.0f})",
            "threshold": f"${project.approval_threshold_usd:,.0f}",
            "auto_approval_limit": project.approval_threshold_usd,
            "items": [],
        },
    }
    for sec_key, sec_data in sections_data.items():
        db.add(
            ArtifactSectionModel(
                id=f"{project.id}-sec-{sec_key}",
                project_id=project.id,
                section_key=sec_key,
                data=sec_data,
                version=1,
                status="approved",
                updated_by=creator.user_id,
                updated_at=now,
            )
        )
        db.add(
            ArtifactSectionVersionModel(
                id=f"{project.id}-sec-{sec_key}-v1",
                project_id=project.id,
                section_key=sec_key,
                data=sec_data,
                version=1,
                status="approved",
                updated_by=creator.user_id,
                created_at=now,
            )
        )

    # 5. Initial generalized Product Brief artifact
    brief_md = (
        f"# {project.name}\n\n"
        f"## Description\n{project.description or 'Not specified yet.'}\n\n"
        f"## Problem Statement\n{project.problem_statement or 'Not specified yet.'}\n\n"
        f"## Target Users\n{project.target_users or 'Not specified yet.'}\n\n"
        f"## Product Goals\n" + ("\n".join(f"- {g}" for g in (project.product_goals or [])) or "- Define initial product goals")
    )
    art = ArtifactModel(
        id=f"art_{uuid.uuid4().hex[:10]}",
        project_id=project.id,
        artifact_type="prd",
        title=f"{project.name} — Product Brief",
        slug="product-brief",
        format="markdown",
        content=brief_md,
        structured_data=sections_data["product_brief"],
        current_version=1,
        status="active",
        created_by=creator.user_id,
        updated_by=creator.user_id,
        created_at=now,
        updated_at=now,
    )
    db.add(art)
    db.flush()
    db.add(
        ArtifactVersionModel(
            artifact_id=art.id,
            project_id=project.id,
            version=1,
            content=brief_md,
            structured_data=sections_data["product_brief"],
            change_summary="Initial project creation",
            created_by=creator.user_id,
            created_at=now,
        )
    )

    # 6. Initial Team Conversation & Agent Runs & Workflow State
    conv = ConversationModel(
        id=f"conv_{project.id}_team",
        project_id=project.id,
        title=f"{project.name} Team Workspace",
        conversation_type="team_shared",
        created_by=creator.user_id,
        created_at=now,
        updated_at=now,
    )
    db.add(conv)
    db.flush()
    for pid, ptype in [(creator.user_id, "human"), ("nova", "agent"), ("pixel", "agent")]:
        db.add(
            ConversationParticipantModel(
                id=f"part_{uuid.uuid4().hex[:8]}",
                conversation_id=conv.id,
                participant_id=pid,
                participant_type=ptype,
                joined_at=now,
                last_read_at=now,
            )
        )

    for aid in ("nova", "pixel"):
        db.add(
            AgentRunModel(
                id=f"run_{project.id}_{aid}_init",
                project_id=project.id,
                agent_id=aid,
                status="idle",
                lifecycle_state="idle",
                task_description=f"{aid.upper()} initialized for {project.name}",
                context_pack={"project_name": project.name, "requirements": [], "section_versions": {}},
                base_context_version=1,
                base_artifact_version=1,
                source="system",
                started_at=now,
            )
        )

    db.add(
        WorkflowStateModel(
            id=f"wf_{project.id}",
            project_id=project.id,
            current_stage="product_discovery",
            display_label="Product Discovery",
            nova_status="Ready to analyze product direction",
            pixel_status="Waiting for confirmed requirements",
            last_action_by=creator.user_id,
            updated_at=now,
        )
    )


@router.get("/projects")
def list_projects(
    team_id: Optional[str] = Query(None),
    include_archived: bool = Query(False),
    user: AuthContext = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
):
    memberships = (
        db.query(TeamMembershipModel)
        .filter(TeamMembershipModel.user_id == user.user_id)
        .all()
    )
    role_by_team = {m.team_id: m.role for m in memberships}
    if not role_by_team:
        return {"projects": []}

    if team_id:
        if team_id not in role_by_team:
            raise HTTPException(status_code=403, detail="Access denied: You are not a member of this team.")
        allowed_teams = [team_id]
    else:
        allowed_teams = list(role_by_team.keys())

    q = db.query(ProjectModel).filter(ProjectModel.team_id.in_(allowed_teams))
    if not include_archived:
        q = q.filter(ProjectModel.status != "archived")
    projects = q.order_by(ProjectModel.updated_at.desc()).all()
    return {
        "projects": [
            _serialize_project(p, role_by_team.get(p.team_id or "", "member"))
            for p in projects
        ]
    }


@router.post("/projects")
def create_project(
    body: CreateProjectRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx, membership = require_team_access(request, body.team_id, db, permission="project:create")
    now = utcnow_str()
    project_id = f"proj_{uuid.uuid4().hex[:10]}"
    clean_name = body.name.strip()
    slug = f"{_slugify(clean_name)}-{project_id[-4:]}"

    if body.template_key == "ledgerflow":
        # Create an isolated copy of the LedgerFlow template scoped strictly to this team
        project = reset_demo_database(db, project_id=project_id)
        project.team_id = body.team_id
        project.name = clean_name or "LedgerFlow Workspace"
        project.slug = slug
        project.description = body.description.strip() or "Expense management & spend governance workspace (template)"
        project.problem_statement = body.problem_statement.strip() or "Manual, slow expense filing and receipt tracking"
        project.target_users = body.target_users.strip() or "Small businesses and finance teams"
        project.product_goals = body.product_goals or ["Real-time expense tracking", "Tiered approval governance"]
        project.template_key = "ledgerflow"
        project.selected_agents = body.selected_agents or ["nova", "pixel"]
        project.approval_threshold_usd = body.approval_threshold_usd
        project.status = "active"
        project.created_by = ctx.user_id
        project.updated_at = now
        db.add(
            ProjectContextModel(
                project_id=project.id,
                product_summary=project.description,
                confirmed_decisions=[],
                rejected_decisions=[],
                pending_questions=[],
                conversation_summary="",
                updated_at=now,
            )
        )
        for aid in ("nova", "pixel"):
            db.add(
                AgentConfigurationModel(
                    project_id=project.id,
                    agent_id=aid,
                    enabled=(aid in project.selected_agents),
                    display_name=aid.upper(),
                    role_title="AI Product Strategist" if aid == "nova" else "AI Prototype Engineer",
                    persona_prompt="",
                    updated_by=ctx.user_id,
                    updated_at=now,
                )
            )
        db.commit()
        db.refresh(project)
        return {"project": _serialize_project(project, membership.role)}

    project = ProjectModel(
        id=project_id,
        team_id=body.team_id,
        name=clean_name,
        slug=slug,
        description=body.description.strip(),
        problem_statement=body.problem_statement.strip(),
        target_users=body.target_users.strip(),
        product_goals=body.product_goals,
        project_type=body.project_type,
        template_key="blank",
        selected_agents=body.selected_agents or ["nova", "pixel"],
        approval_threshold_usd=body.approval_threshold_usd,
        status="active",
        created_by=ctx.user_id,
        context_version=1,
        artifact_version=1,
        created_at=now,
        updated_at=now,
    )
    db.add(project)
    db.flush()

    db.add(
        ProjectMemberModel(
            id=f"{project_id}-{ctx.user_id[:12]}",
            project_id=project_id,
            user_id=ctx.user_id,
            identity_key=ctx.user_id,
            display_name=ctx.display_name,
            email=ctx.email,
            role=membership.role.capitalize(),
            permission_role=membership.role,
            member_type="human",
            joined_at=now,
        )
    )

    _seed_project_defaults(db, project, ctx, body.requirements)
    db.commit()

    log_event(
        db=db,
        project_id=project_id,
        actor_type="human",
        actor_id=ctx.user_id,
        event_type="PROJECT_INITIALIZED",
        context_version=1,
        artifact_version=1,
        payload={
            "project_name": project.name,
            "team_id": project.team_id,
            "template_key": project.template_key,
        },
        auto_commit=True,
    )

    db.refresh(project)
    return {"project": _serialize_project(project, membership.role)}


@router.get("/projects/{project_id}")
def get_project_detail(
    project_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx = require_project_access(request, project_id, db, permission="view")
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"project": _serialize_project(project, ctx.role)}


@router.patch("/projects/{project_id}")
async def update_project_metadata(
    project_id: str,
    body: UpdateProjectRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    perm = "project:archive" if body.status == "archived" else "project:edit"
    ctx = require_project_access(request, project_id, db, permission=perm)
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    if body.name is not None:
        project.name = body.name.strip()
    if body.description is not None:
        project.description = body.description.strip()
    if body.problem_statement is not None:
        project.problem_statement = body.problem_statement.strip()
    if body.target_users is not None:
        project.target_users = body.target_users.strip()
    if body.product_goals is not None:
        project.product_goals = body.product_goals
    if body.selected_agents is not None:
        project.selected_agents = [a for a in body.selected_agents if a in ("nova", "pixel")]
    if body.approval_threshold_usd is not None:
        project.approval_threshold_usd = body.approval_threshold_usd
    if body.status is not None:
        project.status = body.status
        project.archived_at = utcnow_str() if body.status == "archived" else None
    project.updated_at = utcnow_str()

    pctx = db.query(ProjectContextModel).filter(ProjectContextModel.project_id == project_id).first()
    if pctx and (body.description is not None or body.problem_statement is not None):
        pctx.product_summary = project.description or project.problem_statement or pctx.product_summary
        pctx.updated_at = utcnow_str()

    db.commit()
    db.refresh(project)
    await ws_manager.broadcast(project_id, {"type": "PROJECT_UPDATED", "project_id": project_id})
    return {"project": _serialize_project(project, ctx.role)}


@router.delete("/projects/{project_id}")
def delete_project(
    project_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx = require_project_access(request, project_id, db, permission="project:delete")
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    db.delete(project)
    db.commit()
    return {"status": "deleted", "project_id": project_id, "deleted_by": ctx.user_id}


# ------------------------------------------------------------------------------
# Agent Configurations per Project
# ------------------------------------------------------------------------------

@router.get("/projects/{project_id}/agents/config")
def get_agent_configs(
    project_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    require_project_access(request, project_id, db, permission="view")
    rows = db.query(AgentConfigurationModel).filter(AgentConfigurationModel.project_id == project_id).all()
    if not rows:
        return {
            "configs": [
                {
                    "agent_id": "nova",
                    "enabled": True,
                    "display_name": "NOVA",
                    "role_title": "AI Product Strategist",
                    "persona_prompt": "",
                    "model_override": None,
                    "temperature": 0.2,
                    "auto_propose": True,
                },
                {
                    "agent_id": "pixel",
                    "enabled": True,
                    "display_name": "PIXEL",
                    "role_title": "AI Prototype Engineer",
                    "persona_prompt": "",
                    "model_override": None,
                    "temperature": 0.2,
                    "auto_propose": True,
                },
            ]
        }
    return {
        "configs": [
            {
                "id": r.id,
                "agent_id": r.agent_id,
                "enabled": r.enabled,
                "display_name": r.display_name,
                "role_title": r.role_title,
                "persona_prompt": r.persona_prompt,
                "model_override": r.model_override,
                "temperature": r.temperature,
                "auto_propose": r.auto_propose,
                "updated_by": r.updated_by,
                "updated_at": r.updated_at,
            }
            for r in rows
        ]
    }


@router.patch("/projects/{project_id}/agents/config/{agent_id}")
def update_agent_config(
    project_id: str,
    agent_id: str,
    body: AgentConfigUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    aid = agent_id.lower().strip()
    if aid not in ("nova", "pixel"):
        raise HTTPException(status_code=400, detail="Agent ID must be 'nova' or 'pixel'.")
    ctx = require_project_access(request, project_id, db, permission="agent:configure")

    cfg = (
        db.query(AgentConfigurationModel)
        .filter(AgentConfigurationModel.project_id == project_id, AgentConfigurationModel.agent_id == aid)
        .first()
    )
    if not cfg:
        cfg = AgentConfigurationModel(
            project_id=project_id,
            agent_id=aid,
            enabled=True,
            display_name=aid.upper(),
            role_title="AI Product Strategist" if aid == "nova" else "AI Prototype Engineer",
            persona_prompt="",
            updated_by=ctx.user_id,
            updated_at=utcnow_str(),
        )
        db.add(cfg)

    if body.enabled is not None:
        cfg.enabled = body.enabled
    if body.display_name is not None:
        cfg.display_name = body.display_name.strip()
    if body.role_title is not None:
        cfg.role_title = body.role_title.strip()
    if body.persona_prompt is not None:
        cfg.persona_prompt = body.persona_prompt.strip()
    if body.model_override is not None:
        cfg.model_override = body.model_override.strip() or None
    if body.temperature is not None:
        cfg.temperature = body.temperature
    if body.auto_propose is not None:
        cfg.auto_propose = body.auto_propose
    cfg.updated_by = ctx.user_id
    cfg.updated_at = utcnow_str()
    db.commit()
    db.refresh(cfg)
    return {
        "config": {
            "id": cfg.id,
            "agent_id": cfg.agent_id,
            "enabled": cfg.enabled,
            "display_name": cfg.display_name,
            "role_title": cfg.role_title,
            "persona_prompt": cfg.persona_prompt,
            "model_override": cfg.model_override,
            "temperature": cfg.temperature,
            "auto_propose": cfg.auto_propose,
            "updated_at": cfg.updated_at,
        }
    }


# ------------------------------------------------------------------------------
# Generalized Artifacts & Version History
# ------------------------------------------------------------------------------

@router.get("/projects/{project_id}/artifacts")
def list_artifacts(
    project_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    require_project_access(request, project_id, db, permission="view")
    arts = (
        db.query(ArtifactModel)
        .filter(ArtifactModel.project_id == project_id, ArtifactModel.status != "archived")
        .order_by(ArtifactModel.updated_at.desc())
        .all()
    )
    return {
        "artifacts": [
            {
                "id": a.id,
                "project_id": a.project_id,
                "artifact_type": a.artifact_type,
                "title": a.title,
                "slug": a.slug,
                "format": a.format,
                "content": a.content,
                "structured_data": a.structured_data or {},
                "current_version": a.current_version,
                "status": a.status,
                "updated_by": a.updated_by,
                "updated_at": a.updated_at,
                "created_at": a.created_at,
            }
            for a in arts
        ]
    }


@router.post("/projects/{project_id}/artifacts")
async def create_artifact(
    project_id: str,
    body: CreateArtifactRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx = require_project_access(request, project_id, db, permission="artifact:edit")
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    now = utcnow_str()
    slug = f"{_slugify(body.title)}-{uuid.uuid4().hex[:4]}"
    art = ArtifactModel(
        id=f"art_{uuid.uuid4().hex[:10]}",
        project_id=project_id,
        artifact_type=body.artifact_type,
        title=body.title.strip(),
        slug=slug,
        format=body.format,
        content=body.content,
        structured_data=body.structured_data or {},
        current_version=1,
        status="active",
        created_by=ctx.user_id,
        updated_by=ctx.user_id,
        created_at=now,
        updated_at=now,
    )
    db.add(art)
    db.flush()
    db.add(
        ArtifactVersionModel(
            artifact_id=art.id,
            project_id=project_id,
            version=1,
            content=body.content,
            structured_data=body.structured_data or {},
            change_summary=body.change_summary,
            created_by=ctx.user_id,
            created_at=now,
        )
    )
    project.artifact_version += 1
    project.updated_at = now
    db.commit()

    log_event(
        db=db,
        project_id=project_id,
        actor_type="human",
        actor_id=ctx.user_id,
        event_type="ARTIFACT_CREATED",
        context_version=project.context_version,
        artifact_version=project.artifact_version,
        payload={"artifact_id": art.id, "title": art.title, "artifact_type": art.artifact_type},
        auto_commit=True,
    )
    await ws_manager.broadcast(project_id, {"type": "ARTIFACT_UPDATED", "artifact_id": art.id})
    db.refresh(art)
    return {
        "artifact": {
            "id": art.id,
            "title": art.title,
            "artifact_type": art.artifact_type,
            "slug": art.slug,
            "format": art.format,
            "content": art.content,
            "structured_data": art.structured_data,
            "current_version": art.current_version,
            "updated_at": art.updated_at,
        }
    }


@router.get("/projects/{project_id}/artifacts/{artifact_id}")
def get_artifact_with_versions(
    project_id: str,
    artifact_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    require_project_access(request, project_id, db, permission="view")
    art = (
        db.query(ArtifactModel)
        .filter(ArtifactModel.id == artifact_id, ArtifactModel.project_id == project_id)
        .first()
    )
    if not art:
        raise HTTPException(status_code=404, detail="Artifact not found")
    versions = (
        db.query(ArtifactVersionModel)
        .filter(ArtifactVersionModel.artifact_id == art.id)
        .order_by(ArtifactVersionModel.version.desc())
        .all()
    )
    return {
        "artifact": {
            "id": art.id,
            "project_id": art.project_id,
            "artifact_type": art.artifact_type,
            "title": art.title,
            "slug": art.slug,
            "format": art.format,
            "content": art.content,
            "structured_data": art.structured_data,
            "current_version": art.current_version,
            "status": art.status,
            "updated_by": art.updated_by,
            "updated_at": art.updated_at,
        },
        "versions": [
            {
                "id": v.id,
                "version": v.version,
                "content": v.content,
                "structured_data": v.structured_data,
                "change_summary": v.change_summary,
                "source_proposal_id": v.source_proposal_id,
                "created_by": v.created_by,
                "created_at": v.created_at,
            }
            for v in versions
        ],
    }


@router.patch("/projects/{project_id}/artifacts/{artifact_id}")
async def update_artifact_versioned(
    project_id: str,
    artifact_id: str,
    body: UpdateArtifactRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx = require_project_access(request, project_id, db, permission="artifact:edit")
    art = (
        db.query(ArtifactModel)
        .filter(ArtifactModel.id == artifact_id, ArtifactModel.project_id == project_id)
        .first()
    )
    if not art:
        raise HTTPException(status_code=404, detail="Artifact not found")
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()

    now = utcnow_str()
    if body.title is not None:
        art.title = body.title.strip()
    if body.content is not None:
        art.content = body.content
    if body.structured_data is not None:
        art.structured_data = body.structured_data
    if body.status is not None:
        art.status = body.status

    art.current_version += 1
    art.updated_by = ctx.user_id
    art.updated_at = now
    db.add(
        ArtifactVersionModel(
            artifact_id=art.id,
            project_id=project_id,
            version=art.current_version,
            content=art.content,
            structured_data=art.structured_data or {},
            change_summary=body.change_summary,
            created_by=ctx.user_id,
            created_at=now,
        )
    )
    if project:
        project.artifact_version += 1
        project.updated_at = now
    db.commit()

    log_event(
        db=db,
        project_id=project_id,
        actor_type="human",
        actor_id=ctx.user_id,
        event_type="ARTIFACT_UPDATED",
        context_version=project.context_version if project else 1,
        artifact_version=project.artifact_version if project else art.current_version,
        payload={"artifact_id": art.id, "title": art.title, "version": art.current_version},
        auto_commit=True,
    )
    await ws_manager.broadcast(project_id, {"type": "ARTIFACT_UPDATED", "artifact_id": art.id, "version": art.current_version})
    db.refresh(art)
    return {
        "artifact_id": art.id,
        "version": art.current_version,
        "updated_at": now,
        "artifact": {
            "id": art.id,
            "project_id": art.project_id,
            "artifact_type": art.artifact_type,
            "title": art.title,
            "slug": art.slug,
            "format": art.format,
            "content": art.content,
            "structured_data": art.structured_data or {},
            "current_version": art.current_version,
            "status": art.status,
            "updated_by": art.updated_by,
            "updated_at": art.updated_at,
            "created_at": art.created_at,
        },
    }


@router.post("/projects/{project_id}/artifacts/{artifact_id}/restore/{version}")
async def restore_artifact_version(
    project_id: str,
    artifact_id: str,
    version: int,
    request: Request,
    db: Session = Depends(get_db),
):
    ctx = require_project_access(request, project_id, db, permission="artifact:restore")
    art = (
        db.query(ArtifactModel)
        .filter(ArtifactModel.id == artifact_id, ArtifactModel.project_id == project_id)
        .first()
    )
    if not art:
        raise HTTPException(status_code=404, detail="Artifact not found")
    target = (
        db.query(ArtifactVersionModel)
        .filter(ArtifactVersionModel.artifact_id == art.id, ArtifactVersionModel.version == version)
        .first()
    )
    if not target:
        raise HTTPException(status_code=404, detail=f"Version {version} not found")

    now = utcnow_str()
    art.content = target.content
    art.structured_data = target.structured_data or {}
    art.current_version += 1
    art.updated_by = ctx.user_id
    art.updated_at = now
    db.add(
        ArtifactVersionModel(
            artifact_id=art.id,
            project_id=project_id,
            version=art.current_version,
            content=art.content,
            structured_data=art.structured_data,
            change_summary=f"Restored from v{version}",
            created_by=ctx.user_id,
            created_at=now,
        )
    )
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if project:
        project.artifact_version += 1
        project.updated_at = now
    db.commit()

    await ws_manager.broadcast(project_id, {"type": "ARTIFACT_RESTORED", "artifact_id": art.id, "restored_from": version})
    db.refresh(art)
    return {
        "status": "restored",
        "artifact_id": art.id,
        "current_version": art.current_version,
        "artifact": {
            "id": art.id,
            "project_id": art.project_id,
            "artifact_type": art.artifact_type,
            "title": art.title,
            "slug": art.slug,
            "format": art.format,
            "content": art.content,
            "structured_data": art.structured_data or {},
            "current_version": art.current_version,
            "status": art.status,
            "updated_by": art.updated_by,
            "updated_at": art.updated_at,
            "created_at": art.created_at,
        },
    }


@router.get("/projects/{project_id}/artifacts/{artifact_id}/export")
def export_artifact(
    project_id: str,
    artifact_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    require_project_access(request, project_id, db, permission="view")
    art = (
        db.query(ArtifactModel)
        .filter(ArtifactModel.id == artifact_id, ArtifactModel.project_id == project_id)
        .first()
    )
    if not art:
        raise HTTPException(status_code=404, detail="Artifact not found")
    ext = {"markdown": "md", "json": "json", "tsx": "tsx", "html": "html"}.get(art.format, "txt")
    filename = f"{art.slug}-v{art.current_version}.{ext}"
    return PlainTextResponse(
        content=art.content or "",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
