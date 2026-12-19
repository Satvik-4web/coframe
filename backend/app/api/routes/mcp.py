from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from backend.app.api.auth import require_authenticated_user, require_project_access
from backend.app.core.config import is_demo_mode_enabled
from backend.app.db.database import get_db
from backend.app.mcp.server import coframe_mcp_server
from backend.app.mcp.schemas import MCPToolCallRequest, MCPToolCallResponse

router = APIRouter(prefix="/mcp", tags=["mcp"])


@router.get("/tools")
def list_mcp_tools(request: Request, db: Session = Depends(get_db)):
    """
    Exposes the MCP tool discovery manifest for autonomous agents and external tools.
    Lists tool names, descriptions, input schemas, and access control policies.
    """
    if not is_demo_mode_enabled():
        require_authenticated_user(request, db)
    return {
        "status": "online",
        "protocol": "Model Context Protocol (MCP)",
        "version": "1.0.0",
        "server": "COFRAME MCP Workspace Engine",
        "tools": coframe_mcp_server.list_tools(),
    }


@router.post("/call", response_model=MCPToolCallResponse)
async def call_mcp_tool(
    req: MCPToolCallRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Executes a controlled, typed COFRAME workspace tool on behalf of an agent or human.
    Enforces role permissions, input validation, transaction boundaries, and event logging.
    """
    project_id = (req.arguments or {}).get("project_id") or ("demo-ledgerflow" if is_demo_mode_enabled() else None)
    if project_id:
        ctx = require_project_access(request, str(project_id), db, permission="agent:run")
        if ctx.authenticated and not ctx.is_demo and req.caller_type == "human":
            req.caller_id = ctx.user_id
    elif not is_demo_mode_enabled():
        require_authenticated_user(request, db)
    response = await coframe_mcp_server.call_tool(db=db, call_req=req)
    if not response.success and response.error and "not authorized" in response.error:
        raise HTTPException(status_code=403, detail=response.error)
    return response
