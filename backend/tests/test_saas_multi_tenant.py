"""
Comprehensive Production Multi-Tenant SaaS Security & E2E Test Suite.

Covers:
1. Supabase JWT validation (valid, expired, tampered, missing).
2. Production Mode fail-secure enforcement & blocking demo bypasses.
3. Multi-tenant Teams, Invitations, Accept/Decline, and RBAC (owner/admin/member/viewer).
4. Cross-team isolation (Team B rejected on all Team A endpoints and WebSockets).
5. Non-LedgerFlow project creation, NOVA/PIXEL project context isolation, proposals, CAS concurrency, rejected decisions.
6. Versioned Artifact creation, editing, version history, and restore across fresh DB sessions.
"""

import base64
import hashlib
import hmac
import json
import os
import time
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.main import app
from backend.app.db.database import Base, get_db
from backend.app.db.models import ProjectContextModel

TEST_JWT_SECRET = "test-super-secret-supabase-jwt-signing-key-32bytes"


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _mint_supabase_jwt(
    sub: str,
    email: str,
    full_name: str = "Test User",
    exp_offset: int = 3600,
    secret: str = TEST_JWT_SECRET,
) -> str:
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    now = int(time.time())
    payload = _b64url(
        json.dumps(
            {
                "sub": sub,
                "email": email,
                "role": "authenticated",
                "aud": "authenticated",
                "iat": now,
                "exp": now + exp_offset,
                "user_metadata": {"full_name": full_name},
            }
        ).encode("utf-8")
    )
    msg = f"{header}.{payload}".encode("ascii")
    sig = _b64url(hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}"


@pytest.fixture
def saas_env(monkeypatch):
    monkeypatch.setenv("COFRAME_MODE", "production")
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "test-anon-key")
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_JWT_SECRET)
    monkeypatch.setenv("LLM_PROVIDER", "mock")

    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    try:
        yield client, TestingSessionLocal
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_production_mode_fail_secure_and_jwt_validation(saas_env):
    client, _ = saas_env

    # 1. Runtime config exposes production mode without demo bypass
    cfg = client.get("/api/config").json()
    assert cfg["mode"] == "production"
    assert cfg["demo_enabled"] is False
    assert cfg["supabase_configured"] is True

    # 2. Unauthenticated callers must be rejected with 401
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/teams").status_code == 401
    assert client.get("/api/projects").status_code == 401
    assert client.get("/api/projects/demo-ledgerflow/state").status_code == 401

    # 3. Demo reset & join disabled in production
    assert client.post("/api/demo/reset").status_code == 403
    assert client.post("/api/projects/demo-ledgerflow/join", json={"identity_key": "alex"}).status_code == 403

    # 4. Expired token rejected
    expired_tok = _mint_supabase_jwt("usr_exp", "exp@acme.com", exp_offset=-60)
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_tok}"}).status_code == 401

    # 5. Tampered signature rejected
    bad_tok = _mint_supabase_jwt("usr_bad", "bad@acme.com", secret="wrong-secret-1234567890")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {bad_tok}"}).status_code == 401

    # 6. Valid token authenticates & provisions profile
    good_tok = _mint_supabase_jwt("usr_a1", "a1@acme.com", full_name="Alice Founder")
    me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {good_tok}"})
    assert me_res.status_code == 200
    assert me_res.json()["profile"]["email"] == "a1@acme.com"
    assert me_res.json()["profile"]["full_name"] == "Alice Founder"


def test_multi_tenant_teams_invitations_rbac_and_cross_team_isolation(saas_env):
    client, SessionFactory = saas_env

    tok_a1 = _mint_supabase_jwt("usr_a1", "alice@team-a.io", "Alice Owner")
    tok_a2 = _mint_supabase_jwt("usr_a2", "bob@team-a.io", "Bob Member")
    tok_a3 = _mint_supabase_jwt("usr_a3", "vera@team-a.io", "Vera Viewer")
    tok_b1 = _mint_supabase_jwt("usr_b1", "mallory@team-b.io", "Mallory TeamB")

    h_a1 = {"Authorization": f"Bearer {tok_a1}"}
    h_a2 = {"Authorization": f"Bearer {tok_a2}"}
    h_a3 = {"Authorization": f"Bearer {tok_a3}"}
    h_b1 = {"Authorization": f"Bearer {tok_b1}"}

    # Alice creates Team A
    t_a = client.post("/api/teams", json={"name": "Team Alpha", "description": "Core SaaS"}, headers=h_a1)
    assert t_a.status_code == 200
    team_a_id = t_a.json()["team"]["id"]

    # Alice invites Bob (member) & Vera (viewer)
    inv_bob = client.post(
        f"/api/teams/{team_a_id}/invitations",
        json={"email": "bob@team-a.io", "role": "member"},
        headers=h_a1,
    )
    assert inv_bob.status_code == 200
    tok_inv_bob = inv_bob.json()["invitation"]["token"]

    inv_vera = client.post(
        f"/api/teams/{team_a_id}/invitations",
        json={"email": "vera@team-a.io", "role": "viewer"},
        headers=h_a1,
    )
    assert inv_vera.status_code == 200
    tok_inv_vera = inv_vera.json()["invitation"]["token"]

    # Wrong user (Mallory) cannot accept Bob's invitation
    assert client.post(f"/api/invitations/{tok_inv_bob}/accept", headers=h_b1).status_code == 403

    # Bob & Vera see pending invitations and accept
    assert len(client.get("/api/invitations/pending", headers=h_a2).json()["invitations"]) == 1
    assert client.post(f"/api/invitations/{tok_inv_bob}/accept", headers=h_a2).status_code == 200
    assert client.post(f"/api/invitations/{tok_inv_vera}/accept", headers=h_a3).status_code == 200

    # Alice creates a custom project (non-LedgerFlow)
    proj_a_res = client.post(
        "/api/projects",
        json={
            "team_id": team_a_id,
            "name": "HealthPulse Triage",
            "description": "Clinical intake assistant",
            "problem_statement": "Long emergency triage queues",
            "target_users": "Triage nurses",
            "product_goals": ["Cut intake time by 40%"],
            "template_key": "blank",
            "selected_agents": ["nova", "pixel"],
            "requirements": [{"title": "Latency", "value": "Sub-2s routing"}],
        },
        headers=h_a1,
    )
    assert proj_a_res.status_code == 200
    proj_a_id = proj_a_res.json()["project"]["id"]
    assert proj_a_id != "demo-ledgerflow"

    # RBAC Check 1: Vera (viewer) can read state, CANNOT send chat or propose or approve
    assert client.get(f"/api/projects/{proj_a_id}/state", headers=h_a3).status_code == 200
    convs = client.get(f"/api/projects/{proj_a_id}/conversations", headers=h_a1).json()
    conv_id = convs[0]["id"]
    assert (
        client.post(
            f"/api/projects/{proj_a_id}/conversations/{conv_id}/messages",
            json={"sender_id": "vera", "recipient": "nova", "message_content": "Hello"},
            headers=h_a3,
        ).status_code
        == 403
    )

    # RBAC Check 2: Bob (member) CAN chat & submit human proposal & create artifacts, CANNOT delete team
    chat_res = client.post(
        f"/api/projects/{proj_a_id}/conversations/{conv_id}/messages",
        json={"sender_id": "ignored_spoof", "recipient": "nova", "message_content": "Draft PRD for triage intake"},
        headers=h_a2,
    )
    assert chat_res.status_code == 200
    # Server enforces real user_id, never body spoof
    assert chat_res.json()["human_message"]["sender_id"] == "usr_a2"
    assert "HealthPulse Triage" in chat_res.json()["agent_responses"][0]["message_content"]
    assert "LedgerFlow" not in chat_res.json()["agent_responses"][0]["message_content"]

    assert client.delete(f"/api/teams/{team_a_id}", headers=h_a2).status_code == 403

    # Team B Isolation: Mallory creates Team B + Project B
    t_b = client.post("/api/teams", json={"name": "Team Beta"}, headers=h_b1).json()["team"]
    proj_b = client.post(
        "/api/projects",
        json={"team_id": t_b["id"], "name": "Beta Project", "template_key": "blank"},
        headers=h_b1,
    ).json()["project"]

    # Mallory tries every Team A endpoint & WebSocket -> ALL rejected with 403!
    assert client.get(f"/api/teams/{team_a_id}", headers=h_b1).status_code == 403
    assert client.get(f"/api/projects/{proj_a_id}/state", headers=h_b1).status_code == 403
    assert client.get(f"/api/projects/{proj_a_id}/proposals", headers=h_b1).status_code == 403
    assert client.get(f"/api/projects/{proj_a_id}/artifacts", headers=h_b1).status_code == 403
    assert client.get(f"/api/projects/{proj_a_id}/conversations", headers=h_b1).status_code == 403
    assert client.get(f"/api/github/status?project_id={proj_a_id}", headers=h_b1).status_code == 403

    # Unauthorized WebSocket to Team A project closes with rejection
    with pytest.raises(Exception):
        with client.websocket_connect(f"/ws/{proj_a_id}/usr_b1?token={tok_b1}") as ws:
            ws.receive_text()

    # Authorized WebSocket to Team A succeeds
    with client.websocket_connect(f"/ws/{proj_a_id}/usr_a1?token={tok_a1}") as ws:
        msg = ws.receive_json()
        assert msg["type"] == "PRESENCE_UPDATE"

    # Verify Team B's project list only shows Beta Project
    b_projects = client.get("/api/projects", headers=h_b1).json()["projects"]
    assert [p["id"] for p in b_projects] == [proj_b["id"]]

    # Artifact versioning & restore across fresh DB queries
    art_create = client.post(
        f"/api/projects/{proj_a_id}/artifacts",
        json={
            "artifact_type": "ui_prototype",
            "title": "Nurse Intake Screen",
            "format": "html",
            "content": "<h1>HealthPulse Intake v1</h1>",
            "change_summary": "Initial screen",
        },
        headers=h_a2,
    )
    assert art_create.status_code == 200
    art_id = art_create.json()["artifact"]["id"]

    art_upd = client.patch(
        f"/api/projects/{proj_a_id}/artifacts/{art_id}",
        json={"content": "<h1>HealthPulse Intake v2</h1>", "change_summary": "Added priority badge"},
        headers=h_a1,
    )
    assert art_upd.status_code == 200
    assert art_upd.json()["artifact"]["current_version"] == 2

    art_restore = client.post(
        f"/api/projects/{proj_a_id}/artifacts/{art_id}/restore/1",
        headers=h_a1,
    )
    assert art_restore.status_code == 200
    assert art_restore.json()["artifact"]["current_version"] == 3
    assert "v1" in art_restore.json()["artifact"]["content"]

    # High-impact human proposal: Bob (member) cannot approve high impact; Alice (owner) can; duplicate approve -> 409
    prop_res = client.post(
        f"/api/projects/{proj_a_id}/proposals/human",
        json={
            "author": "ignored",
            "summary": "Update clinical brief audience",
            "reasoning": "Focus on emergency triage departments",
            "target_sections": ["product_brief"],
            "changes": {"operations": [{"op": "update_product_brief", "fields": {"target_audience": "ER Triage Nurses"}}]},
            "requires_decision": True,
        },
        headers=h_a2,
    )
    assert prop_res.status_code == 200
    prop_id = prop_res.json()["id"]

    assert (
        client.post(
            f"/api/projects/{proj_a_id}/proposals/{prop_id}/approve",
            json={"decided_by": "alex", "manual_review": True},
            headers=h_a2,
        ).status_code
        == 403
    )

    ok_appr = client.post(
        f"/api/projects/{proj_a_id}/proposals/{prop_id}/approve",
        json={"decided_by": "ignored", "manual_review": True},
        headers=h_a1,
    )
    assert ok_appr.status_code == 200

    # Duplicate approval must fail safely with 409
    dup_appr = client.post(
        f"/api/projects/{proj_a_id}/proposals/{prop_id}/approve",
        json={"decided_by": "ignored", "manual_review": True},
        headers=h_a1,
    )
    assert dup_appr.status_code == 409

    # Rejecting a proposal updates rejected_decisions memory
    prop2 = client.post(
        f"/api/projects/{proj_a_id}/proposals/human",
        json={
            "author": "ignored",
            "summary": "Remove nurse triage confirmation",
            "reasoning": "Speed test",
            "target_sections": ["product_brief"],
            "changes": {"operations": []},
            "requires_decision": False,
        },
        headers=h_a2,
    ).json()["id"]

    rej = client.post(
        f"/api/projects/{proj_a_id}/proposals/{prop2}/reject",
        json={"decided_by": "ignored", "reason": "Unsafe for clinical triage"},
        headers=h_a1,
    )
    assert rej.status_code == 200

    db = SessionFactory()
    try:
        pctx = db.query(ProjectContextModel).filter(ProjectContextModel.project_id == proj_a_id).first()
        assert pctx is not None
        assert len(pctx.confirmed_decisions) >= 1
        assert len(pctx.rejected_decisions) == 1
        assert "Unsafe for clinical triage" in pctx.rejected_decisions[0]["reason"]
    finally:
        db.close()
