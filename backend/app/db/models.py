import datetime

import uuid

from sqlalchemy import (

    Column,

    String,

    Integer,

    BigInteger,

    Boolean,

    DateTime,

    Text,

    JSON,

    ForeignKey,

    Index,

    Float,

    UniqueConstraint,

)

from backend.app.db.database import Base





def utcnow_str():

    return datetime.datetime.now(datetime.timezone.utc).isoformat()





class UserProfileModel(Base):

    __tablename__ = "user_profiles"

    id = Column(String(64), primary_key=True, index=True)  # Matches Supabase auth.users.id

    email = Column(String(255), unique=True, index=True, nullable=False)

    full_name = Column(String(128), nullable=False, default="")

    display_name = Column(String(64), nullable=False, default="")

    avatar_url = Column(String(512), nullable=True)

    job_title = Column(String(128), nullable=True)

    onboarding_completed = Column(Boolean, default=False, nullable=False)

    preferences = Column(JSON, default=dict, nullable=False)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)


class TeamModel(Base):

    __tablename__ = "teams"

    id = Column(String(64), primary_key=True, default=lambda: f"team_{uuid.uuid4().hex[:10]}")

    name = Column(String(128), nullable=False)

    slug = Column(String(128), unique=True, index=True, nullable=False)

    description = Column(Text, default="", nullable=False)

    created_by = Column(String(64), ForeignKey("user_profiles.id"), nullable=False, index=True)

    settings = Column(JSON, default=dict, nullable=False)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)

    archived_at = Column(String(64), nullable=True)


class TeamMembershipModel(Base):

    __tablename__ = "team_memberships"

    id = Column(String(64), primary_key=True, default=lambda: f"tm_{uuid.uuid4().hex[:10]}")

    team_id = Column(String(64), ForeignKey("teams.id"), index=True, nullable=False)

    user_id = Column(String(64), ForeignKey("user_profiles.id"), index=True, nullable=False)

    role = Column(String(32), default="member", nullable=False)  # "owner", "admin", "member", "viewer"

    joined_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)

    __table_args__ = (
        UniqueConstraint("team_id", "user_id", name="uq_team_membership_team_user"),
        Index("idx_tm_team_role", "team_id", "role"),
    )


class TeamInvitationModel(Base):

    __tablename__ = "team_invitations"

    id = Column(String(64), primary_key=True, default=lambda: f"inv_{uuid.uuid4().hex[:10]}")

    team_id = Column(String(64), ForeignKey("teams.id"), index=True, nullable=False)

    email = Column(String(255), index=True, nullable=False)

    role = Column(String(32), default="member", nullable=False)  # "admin", "member", "viewer"

    token = Column(String(128), unique=True, index=True, nullable=False)

    invited_by = Column(String(64), ForeignKey("user_profiles.id"), nullable=False)

    status = Column(String(32), default="pending", index=True, nullable=False)  # "pending", "accepted", "declined", "revoked", "expired"

    expires_at = Column(String(64), nullable=False)

    responded_at = Column(String(64), nullable=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)


class ProjectModel(Base):

    __tablename__ = "projects"



    id = Column(String(64), primary_key=True, index=True)

    team_id = Column(String(64), ForeignKey("teams.id"), index=True, nullable=True)

    name = Column(String(255), nullable=False)

    slug = Column(String(128), nullable=True, index=True)

    description = Column(Text, default="", nullable=False)

    problem_statement = Column(Text, default="", nullable=False)

    target_users = Column(Text, default="", nullable=False)

    product_goals = Column(JSON, default=list, nullable=False)

    project_type = Column(String(64), default="saas_product", nullable=False)

    template_key = Column(String(64), nullable=True)

    selected_agents = Column(JSON, default=lambda: ["nova", "pixel"], nullable=False)

    approval_threshold_usd = Column(Float, default=500.0, nullable=False)

    status = Column(String(32), default="active", index=True, nullable=False)  # "active", "archived"

    created_by = Column(String(64), nullable=True)

    context_version = Column(Integer, default=1, nullable=False)

    artifact_version = Column(Integer, default=1, nullable=False)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)

    archived_at = Column(String(64), nullable=True)





class ProjectMemberModel(Base):

    __tablename__ = "project_members"



    id = Column(String(64), primary_key=True)

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    user_id = Column(String(64), ForeignKey("user_profiles.id"), index=True, nullable=True)

    identity_key = Column(String(64), nullable=False)  # "alex", "maya", or user_id

    display_name = Column(String(128), nullable=False)

    email = Column(String(255), nullable=True)

    role = Column(String(64), nullable=False)          # display role or "founder", "designer"

    permission_role = Column(String(32), default="member", nullable=False)  # "owner", "admin", "member", "viewer"

    member_type = Column(String(32), default="human", nullable=False)

    joined_at = Column(String(64), default=utcnow_str, nullable=False)





class RequirementModel(Base):

    __tablename__ = "requirements"



    id = Column(String(64), primary_key=True)

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    requirement_key = Column(String(64), index=True, nullable=False)  # "REQ_AUDIENCE", etc.

    title = Column(String(255), nullable=False)

    value = Column(JSON, nullable=False)

    version = Column(Integer, default=1, nullable=False)

    status = Column(String(32), default="approved", nullable=False)  # "approved", "draft", "outdated", "rejected"

    updated_by = Column(String(64), default="system", nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_req_proj_key", "project_id", "requirement_key"),

    )





class RequirementVersionModel(Base):

    __tablename__ = "requirement_versions"



    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    requirement_key = Column(String(64), index=True, nullable=False)

    title = Column(String(255), nullable=False)

    value = Column(JSON, nullable=False)

    version = Column(Integer, nullable=False)

    status = Column(String(32), default="approved", nullable=False)  # "approved", "draft", "outdated", "rejected"

    updated_by = Column(String(64), default="system", nullable=False)

    created_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_reqver_proj_key", "project_id", "requirement_key"),

        Index("idx_reqver_proj_status", "project_id", "status"),

    )





class ArtifactSectionModel(Base):

    __tablename__ = "artifact_sections"



    id = Column(String(64), primary_key=True)

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    section_key = Column(String(64), index=True, nullable=False)  # "product_brief", "hero", etc.

    data = Column(JSON, nullable=False)

    version = Column(Integer, default=1, nullable=False)

    status = Column(String(32), default="approved", nullable=False)  # "approved", "draft", "outdated"

    updated_by = Column(String(64), default="system", nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_art_proj_key", "project_id", "section_key"),

    )





class ArtifactSectionVersionModel(Base):

    __tablename__ = "artifact_section_versions"



    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    section_key = Column(String(64), index=True, nullable=False)

    data = Column(JSON, nullable=False)

    version = Column(Integer, nullable=False)

    status = Column(String(32), default="approved", nullable=False)  # "approved", "draft", "outdated"

    updated_by = Column(String(64), default="system", nullable=False)

    created_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_artver_proj_key", "project_id", "section_key"),

    )





class EventModel(Base):

    __tablename__ = "events"



    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))

    sequence_no = Column(Integer, nullable=False, index=True)

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    workspace_id = Column(String(64), nullable=True, index=True)

    actor_type = Column(String(32), nullable=False)  # "human", "agent", "system"

    actor_id = Column(String(64), nullable=False)    # "alex", "maya", "nova", "pixel"

    event_type = Column(String(64), index=True, nullable=False)

    entity_type = Column(String(64), nullable=True, index=True)

    entity_id = Column(String(64), nullable=True, index=True)

    context_version = Column(Integer, nullable=False)

    artifact_version = Column(Integer, nullable=False)

    payload = Column(JSON, default=dict, nullable=False)

    correlation_id = Column(String(64), nullable=True, index=True)

    causation_id = Column(String(64), nullable=True, index=True)

    timestamp = Column(BigInteger, nullable=True, index=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_event_proj_seq", "project_id", "sequence_no"),

        Index("idx_event_corr", "project_id", "correlation_id"),

        Index("idx_event_entity", "entity_type", "entity_id"),

        Index("idx_event_type", "project_id", "event_type"),

    )



    def to_envelope(self) -> dict:

        import datetime

        ts = self.timestamp

        if not ts:

            try:

                ts = int(datetime.datetime.fromisoformat(self.created_at).timestamp() * 1000)

            except Exception:

                ts = int(datetime.datetime.now(datetime.timezone.utc).timestamp() * 1000)

        return {

            "event_id": self.id,

            "workspace_id": self.workspace_id or self.project_id,

            "event_type": self.event_type,

            "actor_type": self.actor_type,

            "actor_id": self.actor_id,

            "entity_type": self.entity_type,

            "entity_id": self.entity_id,

            "payload": self.payload,

            "context_version": self.context_version,

            "artifact_version": self.artifact_version,

            "timestamp": ts,

            "correlation_id": self.correlation_id,

            "causation_id": self.causation_id,

            "created_at": self.created_at,

            "sequence_no": self.sequence_no,

        }





class AgentRunModel(Base):

    __tablename__ = "agent_runs"



    id = Column(String(64), primary_key=True)

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    agent_id = Column(String(32), index=True, nullable=False)  # "nova", "pixel"

    status = Column(String(32), default="idle", nullable=False)  # "idle", "working", "waiting_for_review", "failed", "offline"

    lifecycle_state = Column(String(32), default="idle", nullable=False)  # "offline", "idle", "working", "waiting_for_approval", "recovering_context", "failed"

    task_description = Column(Text, nullable=False)

    context_pack = Column(JSON, nullable=False)

    base_context_version = Column(Integer, nullable=False)

    base_artifact_version = Column(Integer, nullable=False)

    last_checkpoint = Column(JSON, nullable=True)

    completed_work = Column(JSON, default=list, nullable=True)

    pending_work = Column(JSON, default=list, nullable=True)

    idempotency_key = Column(String(64), index=True, nullable=True)

    last_processed_event_seq = Column(Integer, default=0, nullable=False)

    source = Column(String(32), default="live_llm", nullable=False)

    prune_metadata = Column(JSON, nullable=True)

    last_heartbeat = Column(String(64), nullable=True)

    current_task = Column(Text, nullable=True)

    current_proposal_id = Column(String(64), nullable=True)

    task_start_time = Column(String(64), nullable=True)

    last_completed_task = Column(Text, nullable=True)

    started_at = Column(String(64), default=utcnow_str, nullable=False)

    completed_at = Column(String(64), nullable=True)





class ProposalModel(Base):

    __tablename__ = "proposals"



    id = Column(String(64), primary_key=True)

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    agent_id = Column(String(32), index=True, nullable=True)

    created_by = Column(String(64), nullable=True, index=True)

    author_type = Column(String(32), default="agent", nullable=False)  # "agent", "human", "system", "unknown"

    task_id = Column(String(64), nullable=True)

    reviewed_by = Column(String(64), nullable=True)  # e.g. "nova"

    review_outcome = Column(String(32), nullable=True)  # "PASS", "WARNING", "BLOCK"

    review_findings = Column(JSON, nullable=True)

    run_id = Column(String(64), ForeignKey("agent_runs.id"), nullable=True)

    supersedes_proposal_id = Column(String(64), ForeignKey("proposals.id"), nullable=True)

    summary = Column(Text, nullable=False)

    title = Column(String(255), nullable=True)

    reasoning = Column(Text, nullable=False)

    rationale = Column(Text, nullable=True)

    affected_requirements = Column(JSON, default=list, nullable=False)

    affected_artifacts = Column(JSON, default=list, nullable=False)

    target_sections = Column(JSON, default=list, nullable=False)

    changes = Column(JSON, default=dict, nullable=False)

    base_context_version = Column(Integer, nullable=False)

    base_artifact_version = Column(Integer, nullable=False)

    base_section_versions = Column(JSON, default=dict, nullable=False)

    requires_decision = Column(Boolean, default=False, nullable=False)

    assigned_decider_id = Column(String(64), nullable=True)  # "alex" or user_id/role

    status = Column(String(32), default="pending_review", index=True, nullable=False)

    stale_reason = Column(Text, nullable=True)

    conflict_reason = Column(Text, nullable=True)

    proposal_type = Column(String(64), default="prototype_modification", nullable=False)

    reviewed_by_user_id = Column(String(64), nullable=True)

    decided_by_user_id = Column(String(64), nullable=True)

    decided_at = Column(String(64), nullable=True)

    version_tag = Column(String(32), nullable=True)

    source = Column(String(32), default="live_llm", nullable=False)

    is_simulated = Column(Boolean, default=False, nullable=False)

    prune_metadata = Column(JSON, nullable=True)

    prd_data = Column(JSON, nullable=True)

    implementation_data = Column(JSON, nullable=True)

    nova_review = Column(JSON, nullable=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_proposal_proj_status", "project_id", "status"),

    )





class DecisionModel(Base):

    __tablename__ = "decisions"



    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))

    proposal_id = Column(String(64), ForeignKey("proposals.id"), index=True, nullable=False)

    decision = Column(String(32), nullable=False)  # "approved", "rejected", "redirected", "reconciled"

    decided_by = Column(String(64), nullable=False)  # "alex", "maya", or user_id

    decided_by_user_id = Column(String(64), nullable=True)

    note = Column(Text, nullable=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)





class DelegationModel(Base):

    __tablename__ = "delegations"



    id = Column(String(64), primary_key=True, default=lambda: f"del_{uuid.uuid4().hex[:10]}")

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    source_agent = Column(String(32), nullable=False, index=True)   # "nova", "pixel"

    target_agent = Column(String(32), nullable=False, index=True)   # "pixel", "nova"

    task = Column(Text, nullable=False)

    scope = Column(Text, nullable=True)

    acceptance_criteria = Column(JSON, default=list, nullable=False)

    context_version = Column(Integer, default=1, nullable=False)

    artifact_version = Column(Integer, default=1, nullable=False)

    dependencies = Column(JSON, default=list, nullable=False)

    status = Column(String(32), default="pending", index=True, nullable=False)  # "pending", "in_progress", "completed", "failed", "cancelled"

    result_proposal_id = Column(String(64), ForeignKey("proposals.id"), nullable=True)

    feedback = Column(Text, nullable=True)

    correlation_id = Column(String(64), nullable=True, index=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_del_proj_status", "project_id", "status"),

        Index("idx_del_agents", "source_agent", "target_agent"),

    )





class ApprovalRequestModel(Base):

    __tablename__ = "approvals"



    id = Column(String(64), primary_key=True, default=lambda: f"appr_{uuid.uuid4().hex[:10]}")

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    requested_by = Column(String(64), nullable=False, index=True)   # "nova", "pixel"

    title = Column(String(255), nullable=False)

    explanation = Column(Text, nullable=False)

    escalation_reason = Column(Text, nullable=False)

    affected_requirements = Column(JSON, default=list, nullable=False)

    affected_sections = Column(JSON, default=list, nullable=False)

    expected_impact = Column(String(64), default="high", nullable=False)  # "low", "medium", "high", "critical"

    assigned_decider_id = Column(String(64), default="alex", nullable=False)  # "alex" or user_id

    proposal_id = Column(String(64), ForeignKey("proposals.id"), nullable=True)

    status = Column(String(32), default="pending", index=True, nullable=False)  # "pending", "approved", "rejected", "redirected", "clarification_requested"

    resolved_by = Column(String(64), nullable=True)

    resolution_note = Column(Text, nullable=True)

    resolved_at = Column(String(64), nullable=True)

    correlation_id = Column(String(64), nullable=True, index=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_appr_proj_status", "project_id", "status"),

        Index("idx_appr_decider", "project_id", "assigned_decider_id"),

    )





class SharedResourceModel(Base):

    __tablename__ = "resources"



    id = Column(String(64), primary_key=True, default=lambda: f"res_{uuid.uuid4().hex[:10]}")

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    resource_type = Column(String(64), index=True, nullable=False)  # "prototype", "requirement", "proposal", "event", "file", "version_snapshot"

    title = Column(String(255), nullable=False)

    description = Column(Text, nullable=True)

    creator_type = Column(String(32), default="system", nullable=False)  # "human", "agent", "system"

    creator_id = Column(String(64), nullable=False)

    data = Column(JSON, default=dict, nullable=False)

    related_proposal_id = Column(String(64), nullable=True)

    related_event_id = Column(String(64), nullable=True)

    artifact_version = Column(Integer, default=1, nullable=False)

    visibility = Column(String(32), default="workspace", nullable=False)  # "workspace", "restricted"

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_res_proj_type", "project_id", "resource_type"),

    )





class GitHubConnectionModel(Base):

    __tablename__ = "github_connections"



    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False, unique=True)

    owner = Column(String(128), nullable=False)

    repository_name = Column(String(128), nullable=False)

    repository_full_name = Column(String(256), nullable=False)

    repository_url = Column(String(512), nullable=False)

    default_branch = Column(String(128), default="main", nullable=False)

    connection_status = Column(String(32), default="connected", nullable=False)  # "not_connected", "connected", "synchronizing", "sync_successful", "sync_failed", "auth_expired", "permission_denied"

    last_synced_at = Column(String(64), nullable=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)





class GitHubContributionModel(Base):

    __tablename__ = "github_contributions"



    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    proposal_id = Column(String(64), ForeignKey("proposals.id"), index=True, nullable=False)

    repository_full_name = Column(String(256), nullable=False)

    branch_name = Column(String(256), nullable=False)

    base_branch = Column(String(128), default="main", nullable=False)

    commit_sha = Column(String(64), nullable=True)

    pr_number = Column(Integer, nullable=True)

    pr_url = Column(String(512), nullable=True)

    pr_title = Column(String(256), nullable=True)

    pr_status = Column(String(32), default="open", nullable=False)  # "open", "closed", "merged", "draft", "sync_failed"

    sync_status = Column(String(32), default="pending", nullable=False)  # "pending", "publishing", "branch_created", "commit_created", "pr_opened", "sync_failed", "merged", "closed"

    error_message = Column(Text, nullable=True)

    last_synced_at = Column(String(64), nullable=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_contrib_proj_prop", "project_id", "proposal_id"),

    )





class GitHubSyncJobModel(Base):

    __tablename__ = "github_sync_jobs"



    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    proposal_id = Column(String(64), ForeignKey("proposals.id"), index=True, nullable=False)

    contribution_id = Column(String(64), ForeignKey("github_contributions.id"), nullable=True)

    status = Column(String(32), default="pending", nullable=False)  # "pending", "processing", "completed", "failed"

    attempts = Column(Integer, default=0, nullable=False)

    max_attempts = Column(Integer, default=3, nullable=False)

    last_error = Column(Text, nullable=True)

    next_attempt_at = Column(String(64), nullable=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_sync_proj_status", "project_id", "status"),

    )





class PruneReceiptModel(Base):

    __tablename__ = "prune_receipts"



    id = Column(String(64), primary_key=True)

    project_id = Column(String(64), nullable=True, index=True)

    prompt_hash = Column(String(64), nullable=True, index=True)

    cache_hit = Column(Boolean, default=False, nullable=False)

    tokens_prompt = Column(Integer, default=0, nullable=False)

    tokens_completion = Column(Integer, default=0, nullable=False)

    tokens_cached = Column(Integer, default=0, nullable=False)

    cost_usd = Column(Float, default=0.0, nullable=False)

    cost_saved_usd = Column(Float, default=0.0, nullable=False)

    model = Column(String(64), nullable=False)

    shield_status = Column(String(32), default="passed", nullable=False)

    shield_violation = Column(String(64), nullable=True)

    shield_reason = Column(Text, nullable=True)

    signature = Column(Text, nullable=False)

    public_key = Column(Text, nullable=False)

    receipt_data = Column(JSON, nullable=False)

    created_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_prune_proj_created", "project_id", "created_at"),

    )





class ExpenseModel(Base):

    __tablename__ = "expenses"



    id = Column(String(64), primary_key=True, default=lambda: f"exp_{uuid.uuid4().hex[:10]}")

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    submitted_by = Column(String(64), nullable=False)        # "alex", "maya", "employee"

    amount = Column(Float, nullable=False)

    currency = Column(String(8), default="USD", nullable=False)

    category = Column(String(64), nullable=False)            # "Travel", "Meals", "Software", "Equipment", "Office"

    description = Column(Text, nullable=False)

    expense_date = Column(String(64), nullable=False)

    reference = Column(String(128), nullable=True)

    status = Column(String(32), default="pending_approval", index=True, nullable=False)  # "pending_approval", "approved", "rejected"

    threshold_exceeded = Column(Boolean, default=False, nullable=False)

    decided_by = Column(String(64), nullable=True)           # "alex", "maya", or user_id

    decision_reason = Column(Text, nullable=True)

    decided_at = Column(String(64), nullable=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_expense_proj_status", "project_id", "status"),

        Index("idx_expense_category", "project_id", "category"),

    )





class PRDModel(Base):

    __tablename__ = "prds"



    id = Column(String(64), primary_key=True, default=lambda: f"prd_{uuid.uuid4().hex[:10]}")

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    version = Column(Integer, default=1, nullable=False)

    prompt = Column(Text, nullable=False)

    title = Column(String(256), nullable=False)

    product_name = Column(String(128), default="LedgerFlow", nullable=False)

    objective = Column(Text, nullable=False)

    target_audience = Column(Text, nullable=False)

    problem_statement = Column(Text, nullable=False)

    product_direction = Column(Text, nullable=False)

    functional_requirements = Column(JSON, default=list, nullable=False)

    non_functional_requirements = Column(JSON, default=list, nullable=False)

    constraints = Column(JSON, default=list, nullable=False)

    assumptions = Column(JSON, default=list, nullable=False)

    dependencies = Column(JSON, default=list, nullable=False)

    acceptance_criteria = Column(JSON, default=list, nullable=False)

    missing_information = Column(JSON, default=list, nullable=False)

    status = Column(String(32), default="awaiting_confirmation", nullable=False)  # "draft", "awaiting_confirmation", "confirmed"

    confirmed_by = Column(String(64), nullable=True)  # "alex" or user_id

    confirmed_at = Column(String(64), nullable=True)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_prd_proj_ver", "project_id", "version"),

    )





class ImplementationPlanModel(Base):

    __tablename__ = "implementation_plans"



    id = Column(String(64), primary_key=True, default=lambda: f"plan_{uuid.uuid4().hex[:10]}")

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    prd_id = Column(String(64), nullable=True)

    proposal_id = Column(String(64), nullable=True)

    agent_id = Column(String(32), default="pixel", nullable=False)

    title = Column(String(256), nullable=False)

    tasks = Column(JSON, default=list, nullable=False)

    target_sections = Column(JSON, default=list, nullable=False)

    dependencies = Column(JSON, default=list, nullable=False)

    expected_ui_changes = Column(JSON, default=list, nullable=False)

    acceptance_criteria_mapping = Column(JSON, default=list, nullable=False)

    status = Column(String(32), default="planned", nullable=False)  # "planned", "executing", "completed"

    created_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_plan_proj", "project_id"),

    )











class ConversationModel(Base):

    __tablename__ = "conversations"



    id = Column(String(64), primary_key=True, default=lambda: f"conv_{uuid.uuid4().hex[:10]}")

    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)

    title = Column(String(256), nullable=False)

    conversation_type = Column(String(32), default="team_shared", index=True, nullable=False)  # "team_shared", "direct_nova", "direct_pixel"

    associated_task_id = Column(String(64), nullable=True)

    created_by = Column(String(64), default="alex", nullable=False)

    created_at = Column(String(64), default=utcnow_str, nullable=False)

    updated_at = Column(String(64), default=utcnow_str, nullable=False)

    archived_at = Column(String(64), nullable=True)



    __table_args__ = (

        Index("idx_conv_proj_type", "project_id", "conversation_type"),

    )





class ConversationParticipantModel(Base):

    __tablename__ = "conversation_participants"



    id = Column(String(64), primary_key=True, default=lambda: f"part_{uuid.uuid4().hex[:10]}")

    conversation_id = Column(String(64), ForeignKey("conversations.id"), index=True, nullable=False)

    participant_id = Column(String(64), nullable=False)   # "alex", "maya", "nova", "pixel"

    participant_type = Column(String(32), default="human", nullable=False) # "human", "agent"

    joined_at = Column(String(64), default=utcnow_str, nullable=False)

    last_read_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_part_conv_user", "conversation_id", "participant_id"),

    )





class ChatMessageModel(Base):

    __tablename__ = "chat_messages"



    id = Column(String(64), primary_key=True, default=lambda: f"msg_{uuid.uuid4().hex[:10]}")

    conversation_id = Column(String(64), ForeignKey("conversations.id"), index=True, nullable=False)

    sender_id = Column(String(64), nullable=False)         # "alex", "maya", "nova", "pixel", "system"

    sender_type = Column(String(32), default="human", nullable=False)       # "human", "agent", "system"

    recipient_id = Column(String(64), default="team", nullable=True)        # "nova", "pixel", "team", "alex"

    recipient_type = Column(String(32), default="team", nullable=False)     # "agent", "team", "human"

    message_content = Column(Text, nullable=False)

    message_type = Column(String(32), default="human_message", nullable=False) # "human_message", "agent_message", "system_notification", "task_update", "proposal_notification", "decision_notification"

    status = Column(String(32), default="delivered", nullable=False)        # "sent", "delivered", "read"

    related_task_id = Column(String(64), nullable=True)

    related_proposal_id = Column(String(64), nullable=True)

    msg_metadata = Column(JSON, default=dict, nullable=False)

    created_at = Column(String(64), default=utcnow_str, nullable=False)



    __table_args__ = (

        Index("idx_msg_conv_created", "conversation_id", "created_at"),

        Index("idx_msg_proposal", "related_proposal_id"),

    )



class RecoveryRecordModel(Base):
    __tablename__ = "recovery_records"

    id = Column(String(64), primary_key=True, default=lambda: f"rec_{uuid.uuid4().hex[:10]}")
    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)
    agent_id = Column(String(32), index=True, nullable=False)  # "nova", "pixel"
    previous_run_id = Column(String(64), nullable=True)
    checkpoint_reference = Column(JSON, nullable=True)
    previous_context_pack = Column(JSON, nullable=True)
    reconstructed_context_pack = Column(JSON, nullable=False)
    events_consumed = Column(JSON, default=list, nullable=False)
    changes_detected = Column(JSON, default=dict, nullable=False)
    validation_outcome = Column(String(64), default="PASSED", nullable=False)
    conflicts_detected = Column(JSON, default=list, nullable=False)
    resulting_agent_run_id = Column(String(64), nullable=True)
    task_resumed = Column(Boolean, default=False, nullable=False)
    resumed_task_description = Column(Text, nullable=True)
    recovery_status = Column(String(32), default="COMPLETED", nullable=False)  # "COMPLETED", "REBUILT_ONLY", "FAILED", "NO_TASK_TO_RESUME"
    failure_reason = Column(Text, nullable=True)
    created_at = Column(String(64), default=utcnow_str, nullable=False)

    __table_args__ = (
        Index("idx_recovery_proj_agent", "project_id", "agent_id"),
        Index("idx_recovery_created", "created_at"),
    )



class WorkflowStateModel(Base):
    __tablename__ = "workflow_states"

    id = Column(String(64), primary_key=True)
    project_id = Column(String(64), ForeignKey("projects.id"), unique=True, index=True, nullable=False)
    current_stage = Column(String(64), default="product_discovery", nullable=False)
    # Allowed stages:
    # "product_discovery" -> NOVA leads, PIXEL waits
    # "product_clarification" -> NOVA clarifying requirements, PIXEL waits
    # "prd_generation" -> NOVA generating PRD, PIXEL waits
    # "prd_awaiting_confirmation" -> PRD ready for human review, PIXEL waits
    # "prd_confirmed" -> PRD confirmed, PIXEL receives implementation task
    # "implementation_in_progress" -> PIXEL executing implementation task
    # "implementation_submitted" -> PIXEL submitted proposal, NOVA reviewing
    # "implementation_awaiting_approval" -> NOVA reviewed, Alex final decision pending
    # "implementation_applied" -> changes applied to LedgerFlow, ready for next cycle
    display_label = Column(String(128), default="Product Discovery", nullable=False)
    nova_status = Column(String(128), default="Analyzing product ideas", nullable=False)
    pixel_status = Column(String(128), default="Waiting for confirmed requirements", nullable=False)
    active_prd_id = Column(String(64), nullable=True)
    active_pixel_proposal_id = Column(String(64), nullable=True)
    active_task_id = Column(String(64), nullable=True)
    last_action_by = Column(String(64), nullable=True)
    updated_at = Column(String(64), default=utcnow_str, nullable=False)

    __table_args__ = (
        Index("idx_wf_proj", "project_id"),
        Index("idx_wf_stage", "current_stage"),
    )



class ExecutionAssignmentModel(Base):
    __tablename__ = "execution_assignments"

    id = Column(String(64), primary_key=True, default=lambda: f"exec_{uuid.uuid4().hex[:10]}")
    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)
    plan_proposal_id = Column(String(64), ForeignKey("proposals.id"), index=True, nullable=False)
    prd_proposal_id = Column(String(64), ForeignKey("proposals.id"), nullable=True)
    execution_mode = Column(String(32), default="pixel_in_app", nullable=False)  # "connected_ide", "pixel_in_app"
    environment_id = Column(String(64), default="pixel_sandbox", nullable=False)  # "antigravity_ide", "pixel_sandbox", "cursor"
    environment_name = Column(String(128), default="COFRAME PIXEL Engine", nullable=False)
    task_id = Column(String(64), nullable=True)
    assigned_runner = Column(String(64), default="pixel", nullable=False)
    status = Column(String(32), default="ready", index=True, nullable=False)  # "ready", "queued", "dispatching", "running", "testing", "completed", "failed", "interrupted", "cancelled"
    progress_percent = Column(Integer, default=0, nullable=False)
    progress_events = Column(JSON, default=list, nullable=False)
    starting_project_version = Column(Integer, default=1, nullable=False)
    starting_context_version = Column(Integer, default=1, nullable=False)
    files_changed = Column(JSON, default=list, nullable=False)
    test_results = Column(JSON, default=dict, nullable=False)
    result_proposal_id = Column(String(64), ForeignKey("proposals.id"), nullable=True)
    failure_details = Column(Text, nullable=True)
    created_by = Column(String(64), default="alex", nullable=False)
    created_at = Column(String(64), default=utcnow_str, nullable=False)
    completed_at = Column(String(64), nullable=True)

    __table_args__ = (
        Index("idx_exec_proj_status", "project_id", "status"),
        Index("idx_exec_plan", "plan_proposal_id"),
    )


class PixelBuildSessionModel(Base):
    __tablename__ = "pixel_build_sessions"

    id = Column(String(64), primary_key=True, default=lambda: f"pbs_{uuid.uuid4().hex[:10]}")
    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)
    plan_id = Column(String(64), nullable=True, index=True)
    prd_id = Column(String(64), nullable=True, index=True)
    execution_assignment_id = Column(String(64), nullable=True)
    run_id = Column(String(64), nullable=True)
    instruction = Column(Text, nullable=False)
    understanding = Column(Text, nullable=True)
    status = Column(String(32), default="pending", nullable=False)  # pending, building, completed, failed, interrupted
    progress_pct = Column(Integer, default=0, nullable=False)
    current_task_id = Column(String(64), nullable=True)
    tasks = Column(JSON, default=list, nullable=False)
    components = Column(JSON, default=list, nullable=False)
    proposal_id = Column(String(64), nullable=True)
    error_message = Column(Text, nullable=True)
    execution_source = Column(String(32), default="live_llm", nullable=False)  # live_llm, rule_based_fallback
    is_simulated = Column(Boolean, default=False, nullable=False)
    tokens_used = Column(Integer, default=0, nullable=False)
    retry_count = Column(Integer, default=0, nullable=False)
    created_at = Column(String(64), default=utcnow_str, nullable=False)
    updated_at = Column(String(64), default=utcnow_str, nullable=False)
    completed_at = Column(String(64), nullable=True)

    __table_args__ = (
        Index("idx_pixel_build_proj_created", "project_id", "created_at"),
        Index("idx_pixel_build_plan", "project_id", "plan_id"),
    )


class AgentConfigurationModel(Base):
    __tablename__ = "agent_configurations"

    id = Column(String(64), primary_key=True, default=lambda: f"acfg_{uuid.uuid4().hex[:10]}")
    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)
    agent_id = Column(String(32), nullable=False)  # "nova", "pixel"
    enabled = Column(Boolean, default=True, nullable=False)
    display_name = Column(String(64), nullable=False)
    role_title = Column(String(128), nullable=False)
    persona_prompt = Column(Text, default="", nullable=False)
    model_override = Column(String(128), nullable=True)
    temperature = Column(Float, default=0.2, nullable=False)
    auto_propose = Column(Boolean, default=True, nullable=False)
    updated_by = Column(String(64), default="system", nullable=False)
    updated_at = Column(String(64), default=utcnow_str, nullable=False)

    __table_args__ = (
        UniqueConstraint("project_id", "agent_id", name="uq_agent_cfg_proj_agent"),
    )


class ProjectContextModel(Base):
    __tablename__ = "project_contexts"

    id = Column(String(64), primary_key=True, default=lambda: f"pctx_{uuid.uuid4().hex[:10]}")
    project_id = Column(String(64), ForeignKey("projects.id"), unique=True, index=True, nullable=False)
    product_summary = Column(Text, default="", nullable=False)
    confirmed_decisions = Column(JSON, default=list, nullable=False)
    rejected_decisions = Column(JSON, default=list, nullable=False)
    pending_questions = Column(JSON, default=list, nullable=False)
    conversation_summary = Column(Text, default="", nullable=False)
    last_summarized_msg_id = Column(String(64), nullable=True)
    updated_at = Column(String(64), default=utcnow_str, nullable=False)


class ArtifactModel(Base):
    __tablename__ = "artifacts"

    id = Column(String(64), primary_key=True, default=lambda: f"art_{uuid.uuid4().hex[:10]}")
    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)
    artifact_type = Column(String(64), index=True, nullable=False)  # prd, spec, user_stories, design_description, code, ui_prototype, product_plan
    title = Column(String(255), nullable=False)
    slug = Column(String(128), index=True, nullable=False)
    format = Column(String(32), default="markdown", nullable=False)  # markdown, json, tsx, html
    content = Column(Text, default="", nullable=False)
    structured_data = Column(JSON, default=dict, nullable=False)
    current_version = Column(Integer, default=1, nullable=False)
    status = Column(String(32), default="active", nullable=False)  # active, draft, archived
    created_by = Column(String(64), default="system", nullable=False)
    updated_by = Column(String(64), default="system", nullable=False)
    created_at = Column(String(64), default=utcnow_str, nullable=False)
    updated_at = Column(String(64), default=utcnow_str, nullable=False)

    __table_args__ = (
        UniqueConstraint("project_id", "slug", name="uq_artifact_proj_slug"),
        Index("idx_artifact_proj_type", "project_id", "artifact_type"),
    )


class ArtifactVersionModel(Base):
    __tablename__ = "artifact_versions"

    id = Column(String(64), primary_key=True, default=lambda: f"artv_{uuid.uuid4().hex[:10]}")
    artifact_id = Column(String(64), ForeignKey("artifacts.id"), index=True, nullable=False)
    project_id = Column(String(64), ForeignKey("projects.id"), index=True, nullable=False)
    version = Column(Integer, nullable=False)
    content = Column(Text, default="", nullable=False)
    structured_data = Column(JSON, default=dict, nullable=False)
    change_summary = Column(Text, default="", nullable=False)
    source_proposal_id = Column(String(64), nullable=True)
    created_by = Column(String(64), default="system", nullable=False)
    created_at = Column(String(64), default=utcnow_str, nullable=False)

    __table_args__ = (
        UniqueConstraint("artifact_id", "version", name="uq_artifact_ver"),
        Index("idx_artv_proj", "project_id", "artifact_id"),
    )


class NotificationModel(Base):
    __tablename__ = "notifications"

    id = Column(String(64), primary_key=True, default=lambda: f"notif_{uuid.uuid4().hex[:10]}")
    user_id = Column(String(64), ForeignKey("user_profiles.id"), index=True, nullable=False)
    team_id = Column(String(64), nullable=True, index=True)
    project_id = Column(String(64), nullable=True, index=True)
    notification_type = Column(String(64), nullable=False)
    title = Column(String(255), nullable=False)
    body = Column(Text, default="", nullable=False)
    link_tab = Column(String(64), nullable=True)
    entity_id = Column(String(64), nullable=True)
    is_read = Column(Boolean, default=False, index=True, nullable=False)
    created_at = Column(String(64), default=utcnow_str, nullable=False)

    __table_args__ = (
        Index("idx_notif_user_read", "user_id", "is_read"),
    )
