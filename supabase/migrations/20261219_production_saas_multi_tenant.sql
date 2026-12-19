-- ==============================================================================
-- COFRAME — PRODUCTION MULTI-TENANT SAAS MIGRATION (SUPABASE POSTGRESQL)
-- Adds user_profiles, teams, team_memberships, team_invitations,
-- agent_configurations, project_contexts, artifacts, artifact_versions,
-- notifications, extends existing project tables, and enables Row Level Security.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS user_profiles (
    id VARCHAR(64) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(128) NOT NULL DEFAULT '',
    display_name VARCHAR(64) NOT NULL DEFAULT '',
    avatar_url VARCHAR(512),
    job_title VARCHAR(128),
    onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
    preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at VARCHAR(64) NOT NULL,
    updated_at VARCHAR(64) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles(email);

CREATE TABLE IF NOT EXISTS teams (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    slug VARCHAR(128) NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    created_by VARCHAR(64) NOT NULL REFERENCES user_profiles(id) ON DELETE RESTRICT,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at VARCHAR(64) NOT NULL,
    updated_at VARCHAR(64) NOT NULL,
    archived_at VARCHAR(64)
);
CREATE INDEX IF NOT EXISTS idx_teams_slug ON teams(slug);

CREATE TABLE IF NOT EXISTS team_memberships (
    id VARCHAR(64) PRIMARY KEY,
    team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    user_id VARCHAR(64) NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
    joined_at VARCHAR(64) NOT NULL,
    updated_at VARCHAR(64) NOT NULL,
    CONSTRAINT uq_team_membership_team_user UNIQUE (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_tm_team_role ON team_memberships(team_id, role);
CREATE INDEX IF NOT EXISTS idx_tm_user ON team_memberships(user_id);

CREATE TABLE IF NOT EXISTS team_invitations (
    id VARCHAR(64) PRIMARY KEY,
    team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member', 'viewer')),
    token VARCHAR(128) NOT NULL UNIQUE,
    invited_by VARCHAR(64) NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    status VARCHAR(32) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
    expires_at VARCHAR(64) NOT NULL,
    responded_at VARCHAR(64),
    created_at VARCHAR(64) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inv_email ON team_invitations(email);
CREATE INDEX IF NOT EXISTS idx_inv_token ON team_invitations(token);

-- Extend projects & project_members
ALTER TABLE projects ADD COLUMN IF NOT EXISTS team_id VARCHAR(64) REFERENCES teams(id) ON DELETE CASCADE;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS slug VARCHAR(128);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS problem_statement TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS target_users TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS product_goals JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS project_type VARCHAR(64) NOT NULL DEFAULT 'saas_product';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS template_key VARCHAR(64);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS selected_agents JSONB NOT NULL DEFAULT '["nova", "pixel"]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS approval_threshold_usd DOUBLE PRECISION NOT NULL DEFAULT 500.0;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'active';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS created_by VARCHAR(64);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS archived_at VARCHAR(64);
CREATE INDEX IF NOT EXISTS idx_projects_team ON projects(team_id);

ALTER TABLE project_members ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES user_profiles(id) ON DELETE CASCADE;
ALTER TABLE project_members ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE project_members ADD COLUMN IF NOT EXISTS permission_role VARCHAR(32) NOT NULL DEFAULT 'member';
ALTER TABLE project_members ADD COLUMN IF NOT EXISTS joined_at VARCHAR(64);
ALTER TABLE project_members ALTER COLUMN identity_key TYPE VARCHAR(64);
ALTER TABLE project_members ALTER COLUMN display_name TYPE VARCHAR(128);

-- Extend proposals, decisions, approvals, expenses, prds for UUID user IDs & rich metadata
ALTER TABLE proposals ALTER COLUMN assigned_decider_id TYPE VARCHAR(64);
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS title VARCHAR(255);
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS rationale TEXT;
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS affected_artifacts JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS reviewed_by_user_id VARCHAR(64);
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS decided_by_user_id VARCHAR(64);
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS decided_at VARCHAR(64);
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS version_tag VARCHAR(32);

ALTER TABLE decisions ALTER COLUMN decided_by TYPE VARCHAR(64);
ALTER TABLE decisions ADD COLUMN IF NOT EXISTS decided_by_user_id VARCHAR(64);

-- Agent configurations per project
CREATE TABLE IF NOT EXISTS agent_configurations (
    id VARCHAR(64) PRIMARY KEY,
    project_id VARCHAR(64) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    agent_id VARCHAR(32) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    display_name VARCHAR(64) NOT NULL,
    role_title VARCHAR(128) NOT NULL,
    persona_prompt TEXT NOT NULL DEFAULT '',
    model_override VARCHAR(128),
    temperature DOUBLE PRECISION NOT NULL DEFAULT 0.2,
    auto_propose BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by VARCHAR(64) NOT NULL DEFAULT 'system',
    updated_at VARCHAR(64) NOT NULL,
    CONSTRAINT uq_agent_cfg_proj_agent UNIQUE (project_id, agent_id)
);

-- Shared persistent project context & memory
CREATE TABLE IF NOT EXISTS project_contexts (
    id VARCHAR(64) PRIMARY KEY,
    project_id VARCHAR(64) NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
    product_summary TEXT NOT NULL DEFAULT '',
    confirmed_decisions JSONB NOT NULL DEFAULT '[]'::jsonb,
    rejected_decisions JSONB NOT NULL DEFAULT '[]'::jsonb,
    pending_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
    conversation_summary TEXT NOT NULL DEFAULT '',
    last_summarized_msg_id VARCHAR(64),
    updated_at VARCHAR(64) NOT NULL
);

-- Generalized multi-type artifacts & version history
CREATE TABLE IF NOT EXISTS artifacts (
    id VARCHAR(64) PRIMARY KEY,
    project_id VARCHAR(64) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    artifact_type VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(128) NOT NULL,
    format VARCHAR(32) NOT NULL DEFAULT 'markdown',
    content TEXT NOT NULL DEFAULT '',
    structured_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    current_version INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    created_by VARCHAR(64) NOT NULL DEFAULT 'system',
    updated_by VARCHAR(64) NOT NULL DEFAULT 'system',
    created_at VARCHAR(64) NOT NULL,
    updated_at VARCHAR(64) NOT NULL,
    CONSTRAINT uq_artifact_proj_slug UNIQUE (project_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_artifact_proj_type ON artifacts(project_id, artifact_type);

CREATE TABLE IF NOT EXISTS artifact_versions (
    id VARCHAR(64) PRIMARY KEY,
    artifact_id VARCHAR(64) NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
    project_id VARCHAR(64) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    structured_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    change_summary TEXT NOT NULL DEFAULT '',
    source_proposal_id VARCHAR(64),
    created_by VARCHAR(64) NOT NULL DEFAULT 'system',
    created_at VARCHAR(64) NOT NULL,
    CONSTRAINT uq_artifact_ver UNIQUE (artifact_id, version)
);
CREATE INDEX IF NOT EXISTS idx_artv_proj ON artifact_versions(project_id, artifact_id);

-- Notifications
CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    team_id VARCHAR(64),
    project_id VARCHAR(64),
    notification_type VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    link_tab VARCHAR(64),
    entity_id VARCHAR(64),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at VARCHAR(64) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_user_read ON notifications(user_id, is_read);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES FOR SUPABASE POSTGRESQL
-- Ensures direct PostgREST / Realtime clients cannot cross team boundaries.
-- ==============================================================================

CREATE OR REPLACE FUNCTION coframe_is_team_member(target_team_id VARCHAR)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM team_memberships tm
        WHERE tm.team_id = target_team_id
          AND tm.user_id = auth.uid()::text
    );
$$;

CREATE OR REPLACE FUNCTION coframe_can_access_project(target_project_id VARCHAR)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM projects p
        LEFT JOIN team_memberships tm ON tm.team_id = p.team_id AND tm.user_id = auth.uid()::text
        LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = auth.uid()::text
        WHERE p.id = target_project_id
          AND (tm.user_id IS NOT NULL OR pm.user_id IS NOT NULL)
    );
$$;

ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_profiles_self_select" ON user_profiles;
CREATE POLICY "user_profiles_self_select" ON user_profiles
    FOR SELECT USING (
        id = auth.uid()::text
        OR EXISTS (
            SELECT 1 FROM team_memberships tm1
            JOIN team_memberships tm2 ON tm1.team_id = tm2.team_id
            WHERE tm1.user_id = auth.uid()::text AND tm2.user_id = user_profiles.id
        )
    );
DROP POLICY IF EXISTS "user_profiles_self_update" ON user_profiles;
CREATE POLICY "user_profiles_self_update" ON user_profiles
    FOR UPDATE USING (id = auth.uid()::text) WITH CHECK (id = auth.uid()::text);

ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "teams_member_select" ON teams;
CREATE POLICY "teams_member_select" ON teams
    FOR SELECT USING (coframe_is_team_member(id));

ALTER TABLE team_memberships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "team_memberships_member_select" ON team_memberships;
CREATE POLICY "team_memberships_member_select" ON team_memberships
    FOR SELECT USING (coframe_is_team_member(team_id));

ALTER TABLE team_invitations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "team_invitations_member_or_invitee" ON team_invitations;
CREATE POLICY "team_invitations_member_or_invitee" ON team_invitations
    FOR SELECT USING (
        coframe_is_team_member(team_id)
        OR LOWER(email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    );

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "projects_member_select" ON projects;
CREATE POLICY "projects_member_select" ON projects
    FOR SELECT USING (coframe_can_access_project(id));

ALTER TABLE requirements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "requirements_member_select" ON requirements;
CREATE POLICY "requirements_member_select" ON requirements
    FOR SELECT USING (coframe_can_access_project(project_id));

ALTER TABLE artifact_sections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "artifact_sections_member_select" ON artifact_sections;
CREATE POLICY "artifact_sections_member_select" ON artifact_sections
    FOR SELECT USING (coframe_can_access_project(project_id));

ALTER TABLE proposals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "proposals_member_select" ON proposals;
CREATE POLICY "proposals_member_select" ON proposals
    FOR SELECT USING (coframe_can_access_project(project_id));

ALTER TABLE events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "events_member_select" ON events;
CREATE POLICY "events_member_select" ON events
    FOR SELECT USING (coframe_can_access_project(project_id));

ALTER TABLE artifacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "artifacts_member_select" ON artifacts;
CREATE POLICY "artifacts_member_select" ON artifacts
    FOR SELECT USING (coframe_can_access_project(project_id));

ALTER TABLE artifact_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "artifact_versions_member_select" ON artifact_versions;
CREATE POLICY "artifact_versions_member_select" ON artifact_versions
    FOR SELECT USING (coframe_can_access_project(project_id));

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notifications_self_select" ON notifications;
CREATE POLICY "notifications_self_select" ON notifications
    FOR SELECT USING (user_id = auth.uid()::text);
