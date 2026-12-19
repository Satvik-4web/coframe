"""
Authoritative Authentication, Supabase JWT Verification, and Multi-Tenant RBAC.

Never trusts client-supplied identity headers, user IDs, or roles when running
authenticated or in Production Mode.
"""

import base64
import hashlib
import hmac
import json
import logging
import time
import uuid
from dataclasses import dataclass
from typing import Dict, Any, Optional, Set, Tuple
from urllib.parse import urlparse

import httpx
from fastapi import Request, HTTPException, Depends, WebSocket
from sqlalchemy.orm import Session

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa, utils as asym_utils
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature

from backend.app.core.config import (
    get_coframe_mode,
    is_demo_mode_enabled,
    get_supabase_url,
    get_supabase_anon_key,
    get_supabase_jwt_secret,
)
from backend.app.db.database import get_db
from backend.app.db.models import (
    ProjectModel,
    ProjectMemberModel,
    TeamMembershipModel,
    UserProfileModel,
    utcnow_str,
)
from backend.app.db.seed import DEMO_PROJECT_ID

logger = logging.getLogger("coframe.auth")

# Legacy demo in-memory sessions (used ONLY in local demo mode)
ACTIVE_SESSIONS: Dict[str, Dict[str, Any]] = {}

# Short-lived JWKS & remote verification caches
_JWKS_CACHE: Dict[str, Any] = {"keys": [], "fetched_at": 0.0}
_REMOTE_USER_CACHE: Dict[str, Tuple[Dict[str, Any], float]] = {}

ROLE_HIERARCHY = {
    "viewer": 1,
    "member": 2,
    "admin": 3,
    "owner": 4,
}

ROLE_PERMISSIONS: Dict[str, Set[str]] = {
    "viewer": {
        "view",
    },
    "member": {
        "view",
        "chat:send",
        "agent:run",
        "proposal:create",
        "proposal:approve",
        "artifact:edit",
        "requirement:edit",
        "expense:submit",
        "expense:approve",
    },
    "admin": {
        "view",
        "chat:send",
        "agent:run",
        "agent:configure",
        "proposal:create",
        "proposal:approve",
        "proposal:approve_high_impact",
        "artifact:edit",
        "artifact:restore",
        "requirement:edit",
        "requirement:edit_strategic",
        "expense:submit",
        "expense:approve",
        "expense:approve_high",
        "project:create",
        "project:edit",
        "project:archive",
        "project:delete",
        "team:invite",
        "team:manage_members",
        "team:edit",
    },
    "owner": {
        "view",
        "chat:send",
        "agent:run",
        "agent:configure",
        "proposal:create",
        "proposal:approve",
        "proposal:approve_high_impact",
        "artifact:edit",
        "artifact:restore",
        "requirement:edit",
        "requirement:edit_strategic",
        "expense:submit",
        "expense:approve",
        "expense:approve_high",
        "project:create",
        "project:edit",
        "project:archive",
        "project:delete",
        "team:invite",
        "team:manage_members",
        "team:manage_owners",
        "team:edit",
        "team:delete",
    },
}


@dataclass
class AuthContext:
    user_id: str
    email: Optional[str]
    display_name: str
    identity_key: str
    role: str  # 'owner' | 'admin' | 'member' | 'viewer' (or demo role)
    is_demo: bool
    authenticated: bool
    project_id: Optional[str] = None
    team_id: Optional[str] = None

    @property
    def can_approve_high_impact(self) -> bool:
        return "proposal:approve_high_impact" in ROLE_PERMISSIONS.get(self.role, set())


def _b64url_decode(data: str) -> bytes:
    rem = len(data) % 4
    if rem:
        data += "=" * (4 - rem)
    return base64.urlsafe_b64decode(data.encode("ascii"))


def _b64url_to_int(data: str) -> int:
    return int.from_bytes(_b64url_decode(data), "big")


def _extract_bearer_token(request: Optional[Request]) -> Optional[str]:
    if not request or not hasattr(request, "headers"):
        return None
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    return None


def _get_jwks_keys() -> list:
    now = time.time()
    if _JWKS_CACHE["keys"] and (now - _JWKS_CACHE["fetched_at"] < 300):
        return _JWKS_CACHE["keys"]
    supabase_url = get_supabase_url()
    if not supabase_url:
        return []
    try:
        resp = httpx.get(f"{supabase_url}/auth/v1/.well-known/jwks.json", timeout=5.0)
        if resp.status_code == 200:
            keys = resp.json().get("keys", [])
            _JWKS_CACHE["keys"] = keys
            _JWKS_CACHE["fetched_at"] = now
            return keys
    except Exception as exc:
        logger.warning(f"Failed to fetch Supabase JWKS: {exc}")
    return _JWKS_CACHE["keys"]


def _verify_ec_or_rsa_signature(signing_input: bytes, signature: bytes, header: dict, jwk: dict) -> bool:
    alg = header.get("alg", "")
    kty = jwk.get("kty", "")
    if kty == "RSA" and alg == "RS256":
        pub_numbers = rsa.RSAPublicNumbers(
            e=_b64url_to_int(jwk["e"]),
            n=_b64url_to_int(jwk["n"]),
        )
        pub_key = pub_numbers.public_key()
        pub_key.verify(signature, signing_input, padding.PKCS1v15(), hashes.SHA256())
        return True
    if kty == "EC" and alg == "ES256":
        curve = ec.SECP256R1()
        pub_numbers = ec.EllipticCurvePublicNumbers(
            x=_b64url_to_int(jwk["x"]),
            y=_b64url_to_int(jwk["y"]),
            curve=curve,
        )
        pub_key = pub_numbers.public_key()
        half = len(signature) // 2
        r = int.from_bytes(signature[:half], "big")
        s = int.from_bytes(signature[half:], "big")
        der_sig = encode_dss_signature(r, s)
        pub_key.verify(der_sig, signing_input, ec.ECDSA(hashes.SHA256()))
        return True
    return False


def verify_supabase_jwt(token: str) -> Dict[str, Any]:
    """
    Validates a Supabase JWT access token independently on the server.
    Supports HS256 (SUPABASE_JWT_SECRET), RS256/ES256 (Supabase JWKS),
    and remote /auth/v1/user verification when SUPABASE_URL + SUPABASE_ANON_KEY are configured.
    Raises HTTPException(401) on invalid, expired, or tampered tokens.
    """
    if not token or token.count(".") != 2:
        raise HTTPException(status_code=401, detail="Invalid authentication token format.")

    parts = token.split(".")
    try:
        header = json.loads(_b64url_decode(parts[0]).decode("utf-8"))
        payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
        signature = _b64url_decode(parts[2])
    except Exception:
        raise HTTPException(status_code=401, detail="Malformed authentication token.")

    exp = payload.get("exp")
    if exp is not None:
        try:
            if float(exp) <= time.time():
                raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
        except (TypeError, ValueError):
            raise HTTPException(status_code=401, detail="Invalid token expiration claim.")

    sub = payload.get("sub")
    if not sub:
        raise HTTPException(status_code=401, detail="Token missing subject identifier.")

    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    alg = header.get("alg", "")
    jwt_secret = get_supabase_jwt_secret()
    verified = False

    # 1. Local HS256 verification
    if alg == "HS256" and jwt_secret:
        expected_sig = hmac.new(jwt_secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
        if hmac.compare_digest(expected_sig, signature):
            verified = True
        else:
            raise HTTPException(status_code=401, detail="Invalid token signature.")

    # 2. Local JWKS verification (RS256 / ES256)
    if not verified and alg in ("RS256", "ES256"):
        keys = _get_jwks_keys()
        kid = header.get("kid")
        candidates = [k for k in keys if not kid or k.get("kid") == kid]
        for jwk in candidates:
            try:
                if _verify_ec_or_rsa_signature(signing_input, signature, header, jwk):
                    verified = True
                    break
            except Exception:
                continue
        if candidates and not verified:
            raise HTTPException(status_code=401, detail="Token signature verification failed.")

    # 3. Remote Supabase /auth/v1/user verification fallback
    if not verified:
        supabase_url = get_supabase_url()
        anon_key = get_supabase_anon_key()
        if supabase_url and anon_key:
            cached = _REMOTE_USER_CACHE.get(token)
            now = time.time()
            if cached and cached[1] > now:
                return cached[0]
            try:
                resp = httpx.get(
                    f"{supabase_url}/auth/v1/user",
                    headers={"apikey": anon_key, "Authorization": f"Bearer {token}"},
                    timeout=5.0,
                )
                if resp.status_code == 200:
                    user_data = resp.json()
                    claims = {
                        "sub": user_data.get("id") or sub,
                        "email": user_data.get("email") or payload.get("email"),
                        "user_metadata": user_data.get("user_metadata") or payload.get("user_metadata") or {},
                        "exp": exp,
                    }
                    cache_until = min(now + 60.0, float(exp)) if exp else now + 60.0
                    _REMOTE_USER_CACHE[token] = (claims, cache_until)
                    return claims
                raise HTTPException(status_code=401, detail="Authentication session rejected by identity provider.")
            except HTTPException:
                raise
            except Exception as exc:
                logger.warning(f"Remote Supabase token check failed: {exc}")
                raise HTTPException(status_code=401, detail="Unable to verify authentication session.")

    if not verified:
        raise HTTPException(
            status_code=401,
            detail="Authentication token could not be verified. Check server auth configuration.",
        )

    return payload


def upsert_user_profile_from_claims(db: Session, claims: Dict[str, Any]) -> UserProfileModel:
    """Ensures a verified Supabase user has an up-to-date UserProfileModel row."""
    user_id = str(claims["sub"])
    email = (claims.get("email") or f"{user_id}@users.coframe.local").lower().strip()
    meta = claims.get("user_metadata") or {}
    full_name = (
        meta.get("full_name")
        or meta.get("name")
        or claims.get("name")
        or email.split("@")[0].replace(".", " ").title()
    )
    display_name = (meta.get("display_name") or full_name or email.split("@")[0])[:64]
    avatar_url = meta.get("avatar_url") or meta.get("picture")

    profile = db.query(UserProfileModel).filter(UserProfileModel.id == user_id).first()
    if not profile:
        # Handle edge case where an existing email profile exists with different id (shouldn't happen normally)
        profile = UserProfileModel(
            id=user_id,
            email=email,
            full_name=full_name[:128],
            display_name=display_name,
            avatar_url=avatar_url,
            onboarding_completed=False,
            preferences={},
            created_at=utcnow_str(),
            updated_at=utcnow_str(),
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)
    else:
        changed = False
        if email and profile.email != email:
            profile.email = email
            changed = True
        if avatar_url and not profile.avatar_url:
            profile.avatar_url = avatar_url
            changed = True
        if changed:
            profile.updated_at = utcnow_str()
            db.commit()
            db.refresh(profile)
    return profile


def require_authenticated_user(request: Request, db: Session = Depends(get_db)) -> AuthContext:
    """
    Requires a verified Supabase Bearer JWT and returns the authenticated user profile context.
    Used for account, team, invitation, notification, and project creation endpoints.
    """
    token = _extract_bearer_token(request)
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    # Reject legacy local-demo session tokens on production user endpoints
    if token.startswith("coframe_alex_") or token.startswith("coframe_maya_"):
        raise HTTPException(status_code=401, detail="Demo session tokens cannot access authenticated SaaS accounts.")

    claims = verify_supabase_jwt(token)
    profile = upsert_user_profile_from_claims(db, claims)
    return AuthContext(
        user_id=profile.id,
        email=profile.email,
        display_name=profile.display_name or profile.full_name or profile.email,
        identity_key=profile.id,
        role="member",
        is_demo=False,
        authenticated=True,
    )


def get_optional_authenticated_user(request: Request, db: Session = Depends(get_db)) -> Optional[AuthContext]:
    token = _extract_bearer_token(request)
    if not token or token.startswith("coframe_alex_") or token.startswith("coframe_maya_"):
        return None
    claims = verify_supabase_jwt(token)
    profile = upsert_user_profile_from_claims(db, claims)
    return AuthContext(
        user_id=profile.id,
        email=profile.email,
        display_name=profile.display_name or profile.full_name or profile.email,
        identity_key=profile.id,
        role="member",
        is_demo=False,
        authenticated=True,
    )


def require_team_access(
    request: Request,
    team_id: str,
    db: Session,
    permission: str = "view",
) -> Tuple[AuthContext, TeamMembershipModel]:
    """Verifies JWT and checks caller's TeamMembershipModel + RBAC permission."""
    user_ctx = require_authenticated_user(request, db)
    membership = (
        db.query(TeamMembershipModel)
        .filter(
            TeamMembershipModel.team_id == team_id,
            TeamMembershipModel.user_id == user_ctx.user_id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="Access denied: You are not a member of this team.")

    allowed = ROLE_PERMISSIONS.get(membership.role, set())
    if permission and permission not in allowed:
        raise HTTPException(
            status_code=403,
            detail=f"Permission denied: Role '{membership.role}' does not allow '{permission}'.",
        )
    user_ctx.role = membership.role
    user_ctx.team_id = team_id
    return user_ctx, membership


def _resolve_demo_caller(request: Optional[Request], db: Session, project_id: str) -> Optional[AuthContext]:
    """Resolves local demo identity ONLY when demo mode is enabled and targeting DEMO_PROJECT_ID."""
    if not request or not hasattr(request, "headers") or not is_demo_mode_enabled() or project_id != DEMO_PROJECT_ID:
        return None

    session_token = request.headers.get("X-COFRAME-Session")
    if not session_token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            cand = auth_header[7:].strip()
            if cand in ACTIVE_SESSIONS:
                session_token = cand

    if session_token and session_token in ACTIVE_SESSIONS:
        sess = ACTIVE_SESSIONS[session_token]
        ik = sess["identity_key"]
        role = "owner" if ik == "alex" else "member"
        return AuthContext(
            user_id=ik,
            email=None,
            display_name=sess["display_name"],
            identity_key=ik,
            role=role,
            is_demo=True,
            authenticated=True,
            project_id=sess["project_id"],
        )

    identity_key = request.headers.get("X-COFRAME-Identity")
    if identity_key:
        ik = identity_key.lower().strip()
        member = (
            db.query(ProjectMemberModel)
            .filter(ProjectMemberModel.project_id == project_id, ProjectMemberModel.identity_key == ik)
            .first()
        )
        if not member:
            raise HTTPException(
                status_code=401,
                detail=f"Invalid credentials: Identity '{ik}' not found in project membership.",
            )
        role = "owner" if ik == "alex" else "member"
        return AuthContext(
            user_id=ik,
            email=None,
            display_name=member.display_name,
            identity_key=ik,
            role=role,
            is_demo=True,
            authenticated=True,
            project_id=project_id,
        )
    return None


def require_project_access(
    request: Request,
    project_id: str,
    db: Session,
    permission: str = "view",
    fallback_demo_identity: Optional[str] = None,
) -> AuthContext:
    """
    Universal authorization guard for project-scoped endpoints.
    - In Production Mode (and for all team-owned projects even in local mode):
      Requires verified Supabase JWT + TeamMembership / ProjectMember membership + RBAC check.
    - In Local Demo Mode for `demo-ledgerflow` only:
      Supports Alex/Maya session headers or legacy test callers cleanly.
    """
    # 1. Check for real Bearer JWT first
    auth_user = get_optional_authenticated_user(request, db)
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()

    if auth_user is not None:
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
        if project.status == "archived" and permission != "view" and permission != "project:archive":
            raise HTTPException(status_code=400, detail="Project is archived and read-only.")

        eff_role: Optional[str] = None
        if project.team_id:
            tm = (
                db.query(TeamMembershipModel)
                .filter(
                    TeamMembershipModel.team_id == project.team_id,
                    TeamMembershipModel.user_id == auth_user.user_id,
                )
                .first()
            )
            if tm:
                eff_role = tm.role

        pm = (
            db.query(ProjectMemberModel)
            .filter(
                ProjectMemberModel.project_id == project_id,
                ProjectMemberModel.user_id == auth_user.user_id,
            )
            .first()
        )
        if pm and pm.permission_role in ROLE_PERMISSIONS:
            if not eff_role or ROLE_HIERARCHY.get(pm.permission_role, 0) > ROLE_HIERARCHY.get(eff_role, 0):
                eff_role = pm.permission_role

        if not eff_role:
            raise HTTPException(
                status_code=403,
                detail="Access denied: You do not belong to the team that owns this project.",
            )

        if permission and permission not in ROLE_PERMISSIONS.get(eff_role, set()):
            raise HTTPException(
                status_code=403,
                detail=f"Permission denied: Role '{eff_role}' is not authorized to perform '{permission}'.",
            )

        auth_user.role = eff_role
        auth_user.project_id = project_id
        auth_user.team_id = project.team_id
        return auth_user

    # 2. No real JWT provided -> Fail securely if Production Mode or non-demo project
    if is_demo_mode_enabled() and not project and project_id != DEMO_PROJECT_ID:
        raise HTTPException(status_code=404, detail="Project not found")
    if not is_demo_mode_enabled() or project_id != DEMO_PROJECT_ID:
        raise HTTPException(status_code=401, detail="Authentication required. Provide a valid Bearer access token.")

    # 3. Local Demo Mode (`demo-ledgerflow` only)
    demo_ctx = _resolve_demo_caller(request, db, project_id)
    if demo_ctx:
        if (
            fallback_demo_identity
            and demo_ctx.authenticated
            and fallback_demo_identity.strip().lower() != demo_ctx.identity_key
        ):
            raise HTTPException(
                status_code=403,
                detail=f"Security violation: Authenticated participant '{demo_ctx.identity_key}' cannot perform action as '{fallback_demo_identity.strip().lower()}'.",
            )
        if permission and permission not in ROLE_PERMISSIONS.get(demo_ctx.role, set()):
            raise HTTPException(
                status_code=403,
                detail=f"Access denied: Founder authorization required — '{demo_ctx.display_name}' ({demo_ctx.role}) cannot perform '{permission}'.",
            )
        return demo_ctx

    # Legacy unheadered demo callers / automated demo tests
    claimed = (fallback_demo_identity or "alex").lower().strip()
    if claimed not in ("alex", "maya"):
        if permission in ("proposal:create", "chat:send"):
            raise HTTPException(
                status_code=403,
                detail=f"Unauthorized contributor '{claimed}'. Only 'alex' or 'maya' may submit proposals or messages.",
            )
        raise HTTPException(
            status_code=400,
            detail=f"Invalid decider identity '{claimed}'. Only 'alex' or 'maya' are permitted in demo mode.",
        )
    role = "owner" if claimed == "alex" else "member"
    if permission and permission not in ROLE_PERMISSIONS.get(role, set()):
        raise HTTPException(
            status_code=403,
            detail=f"Access denied: Founder authorization required — '{claimed.capitalize()}' is not authorized to perform '{permission}'.",
        )
    return AuthContext(
        user_id=claimed,
        email=None,
        display_name=claimed.capitalize(),
        identity_key=claimed,
        role=role,
        is_demo=True,
        authenticated=False,
        project_id=project_id,
    )


def verify_websocket_access(
    websocket: WebSocket,
    project_id: str,
    identity_key: str,
    db: Session,
) -> Optional[AuthContext]:
    """
    Validates WebSocket connection BEFORE accepting the socket.
    - Production / team projects: requires ?token=<jwt> and verified team/project membership.
    - Local Demo Mode (`demo-ledgerflow`): allows valid demo identity ('alex', 'maya', or project member).
    """
    token = websocket.query_params.get("token")
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()

    if token and not token.startswith("coframe_alex_") and not token.startswith("coframe_maya_"):
        try:
            claims = verify_supabase_jwt(token)
        except HTTPException:
            return None
        profile = upsert_user_profile_from_claims(db, claims)
        if not project:
            return None
        eff_role = None
        if project.team_id:
            tm = (
                db.query(TeamMembershipModel)
                .filter(TeamMembershipModel.team_id == project.team_id, TeamMembershipModel.user_id == profile.id)
                .first()
            )
            if tm:
                eff_role = tm.role
        pm = (
            db.query(ProjectMemberModel)
            .filter(ProjectMemberModel.project_id == project_id, ProjectMemberModel.user_id == profile.id)
            .first()
        )
        if pm and pm.permission_role in ROLE_PERMISSIONS:
            eff_role = eff_role or pm.permission_role
        if not eff_role:
            return None
        return AuthContext(
            user_id=profile.id,
            email=profile.email,
            display_name=profile.display_name or profile.full_name or profile.email,
            identity_key=profile.id,
            role=eff_role,
            is_demo=False,
            authenticated=True,
            project_id=project_id,
            team_id=project.team_id,
        )

    # Without JWT, allow ONLY in explicit local demo mode for DEMO_PROJECT_ID
    if not is_demo_mode_enabled() or project_id != DEMO_PROJECT_ID:
        return None

    ik = identity_key.lower().strip()
    if ik in ("alex", "maya"):
        return AuthContext(
            user_id=ik,
            email=None,
            display_name=ik.capitalize(),
            identity_key=ik,
            role="owner" if ik == "alex" else "member",
            is_demo=True,
            authenticated=False,
            project_id=project_id,
        )
    member = (
        db.query(ProjectMemberModel)
        .filter(ProjectMemberModel.project_id == project_id, ProjectMemberModel.identity_key == ik)
        .first()
    )
    if not member:
        return None
    return AuthContext(
        user_id=ik,
        email=None,
        display_name=member.display_name,
        identity_key=ik,
        role=member.permission_role or "member",
        is_demo=True,
        authenticated=False,
        project_id=project_id,
    )


# ------------------------------------------------------------------------------
# Backward-compatible helpers for existing routes & tests
# ------------------------------------------------------------------------------

def create_session(project_id: str, identity_key: str, role: str, display_name: str) -> str:
    """Generates and registers an authoritative local demo session token."""
    session_token = f"coframe_{identity_key}_{uuid.uuid4().hex[:16]}"
    ACTIVE_SESSIONS[session_token] = {
        "session_token": session_token,
        "project_id": project_id,
        "identity_key": identity_key,
        "role": role,
        "display_name": display_name,
        "created_at": time.time(),
    }
    return session_token


def get_current_identity(request: Request, db: Session = Depends(get_db)) -> Optional[Dict[str, Any]]:
    """
    Extracts and validates caller identity from JWT, session headers, or demo headers.
    Never trusts request body alone.
    """
    auth_user = get_optional_authenticated_user(request, db)
    if auth_user:
        return {
            "user_id": auth_user.user_id,
            "identity_key": auth_user.user_id,
            "role": auth_user.role,
            "display_name": auth_user.display_name,
            "email": auth_user.email,
            "project_id": None,
            "session_token": None,
            "authenticated": True,
            "is_demo": False,
        }

    if not is_demo_mode_enabled():
        return None

    session_token = request.headers.get("X-COFRAME-Session")
    if not session_token:
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            session_token = auth_header[7:].strip()

    if session_token and session_token in ACTIVE_SESSIONS:
        sess = ACTIVE_SESSIONS[session_token]
        return {
            "identity_key": sess["identity_key"],
            "role": sess["role"],
            "display_name": sess["display_name"],
            "project_id": sess["project_id"],
            "session_token": session_token,
            "authenticated": True,
            "is_demo": True,
        }

    identity_key = request.headers.get("X-COFRAME-Identity")
    if identity_key:
        ik = identity_key.lower().strip()
        member = (
            db.query(ProjectMemberModel)
            .filter(ProjectMemberModel.identity_key == ik)
            .first()
        )
        if member:
            return {
                "identity_key": member.identity_key,
                "role": member.role,
                "display_name": member.display_name,
                "project_id": member.project_id,
                "session_token": None,
                "authenticated": True,
                "is_demo": True,
            }
        raise HTTPException(
            status_code=401,
            detail=f"Invalid credentials: Identity '{ik}' not found in project membership.",
        )

    return None


def verify_governance_authorization(
    caller: Optional[Dict[str, Any]],
    claimed_identity: str,
    action_type: str = "proposal_decision",
    db: Optional[Session] = None,
    project_id: Optional[str] = None,
) -> str:
    """
    Validates governance action authorization across both Production Mode and Local Demo Mode.
    """
    if caller and caller.get("authenticated") and not caller.get("is_demo"):
        # Real authenticated user: enforce membership and RBAC strictly from DB, ignoring claimed_identity spoofing
        if db is None or not project_id:
            return caller["identity_key"]
        project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
        eff_role = None
        if project.team_id:
            tm = (
                db.query(TeamMembershipModel)
                .filter(TeamMembershipModel.team_id == project.team_id, TeamMembershipModel.user_id == caller["user_id"])
                .first()
            )
            if tm:
                eff_role = tm.role
        pm = (
            db.query(ProjectMemberModel)
            .filter(ProjectMemberModel.project_id == project_id, ProjectMemberModel.user_id == caller["user_id"])
            .first()
        )
        if pm and pm.permission_role in ROLE_PERMISSIONS:
            eff_role = eff_role or pm.permission_role
        if not eff_role:
            raise HTTPException(status_code=403, detail="Access denied: Not a member of this project's team.")
        perm_map = {
            "founder_requirement": "requirement:edit_strategic",
            "requirement_edit": "requirement:edit",
            "artifact_edit": "artifact:edit",
            "proposal_decision": "proposal:approve",
            "high_impact_decision": "proposal:approve_high_impact",
        }
        req_perm = perm_map.get(action_type, "proposal:approve")
        if req_perm not in ROLE_PERMISSIONS.get(eff_role, set()):
            raise HTTPException(
                status_code=403,
                detail=f"Permission denied: Role '{eff_role}' is not authorized for '{action_type}'.",
            )
        return caller["user_id"]

    # Non-demo projects or Production Mode must never fall back to Alex/Maya demo identities
    if not is_demo_mode_enabled() or (project_id and project_id != DEMO_PROJECT_ID):
        raise HTTPException(status_code=401, detail="Authentication required for this workspace.")

    claimed = claimed_identity.lower().strip()
    if caller and caller.get("authenticated"):
        if caller["identity_key"] != claimed:
            raise HTTPException(
                status_code=403,
                detail=f"Security violation: Authenticated participant '{caller['identity_key']}' cannot perform action as '{claimed}'.",
            )
        role = caller["role"]
    else:
        if claimed not in ("alex", "maya"):
            raise HTTPException(
                status_code=400,
                detail=f"Invalid decider identity '{claimed}'. Demo allows only 'alex' or 'maya'.",
            )
        role = "founder" if claimed == "alex" else "designer"

    is_founder = "founder" in str(role).lower() or claimed == "alex"
    if action_type == "founder_requirement" and not is_founder:
        raise HTTPException(
            status_code=403,
            detail=f"Permission denied: Strategic requirements can only be modified by the Founder (Alex). '{claimed.capitalize()}' is not authorized.",
        )

    return claimed
