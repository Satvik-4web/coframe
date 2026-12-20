import {
  FullProjectState,
  Proposal,
  ObserverSummary,
  Delegation,
  ApprovalRequest,
  SharedResource,
  MCPToolManifest,
  GitHubConnectionStatus,
  GitHubRepository,
  GitHubBranch,
  GitHubCommit,
  GitHubPullRequest,
  GitHubContribution,
  PublishProposalResult,
  PruneStatus,
  PruneDemoTrace,
  PruneMetadata,
  Conversation,
  ChatMessage,
  ProposalStats,
  ProposalConflictDetail,
  WorkflowStageInfo,
  RuntimeConfig,
  AuthMeResponse,
  UserProfile,
  TeamSummary,
  TeamDetailResponse,
  TeamRole,
  TeamInvitation,
  ProjectInfo,
  AgentConfigItem,
  ProjectArtifact,
  ArtifactVersionItem,
  UserNotification,
} from '../types';
import {
  getValidAccessToken,
  refreshAuthSession,
  setStoredSession,
} from './supabaseAuth';

const rawApiUrl = (import.meta as any).env?.VITE_API_URL;
const ENV_API_URL = rawApiUrl ? String(rawApiUrl).replace(/\/+$/, '') : '';
export const API_BASE = ENV_API_URL ? `${ENV_API_URL}/api` : '/api';

export function getActiveProjectId(): string {
  return localStorage.getItem('coframe_active_project_id') || '';
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const token = await getValidAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else if (localStorage.getItem('coframe_demo_mode') === '1') {
    const sess = localStorage.getItem('coframe_session');
    const ident = localStorage.getItem('coframe_identity');
    if (sess) headers.set('X-COFRAME-Session', sess);
    if (ident) headers.set('X-COFRAME-Identity', ident);
  }

  const res = await fetch(input, { ...init, headers });
  if (res.status === 401 && token) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.access_token) {
      headers.set('Authorization', `Bearer ${refreshed.access_token}`);
      return fetch(input, { ...init, headers });
    }
    setStoredSession(null);
  }
  return res;
}

export async function fetchProjectState(projectId: string = getActiveProjectId()): Promise<FullProjectState> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/state`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to fetch project state');
  }
  return res.json();
}

export async function resetDemo(): Promise<any> {
  const res = await apiFetch(`${API_BASE}/demo/reset`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to reset demo');
  return res.json();
}

export async function joinProject(projectId: string, identityKey: 'alex' | 'maya'): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity_key: identityKey }),
  });
  if (!res.ok) throw new Error('Failed to join project');
  return res.json();
}

export async function startCollaboration(projectId: string): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/start`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to start collaboration');
  return res.json();
}

export async function updateRequirement(
  projectId: string,
  requirementKey: string,
  value: any,
  editorId: string = 'alex'
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/requirements/${requirementKey}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value, editor_id: editorId }),
  });
  if (!res.ok) throw new Error('Failed to update requirement');
  return res.json();
}

export async function editArtifactSection(
  projectId: string,
  sectionKey: string,
  expectedVersion: number,
  data: Record<string, any>,
  editorId: string = 'maya'
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/artifact/sections/${sectionKey}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expected_version: expectedVersion, data, editor_id: editorId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to edit section');
  }
  return res.json();
}

export async function createHumanProposal(
  projectId: string,
  payload: {
    author: string;
    summary: string;
    reasoning: string;
    target_sections: string[];
    changes: Record<string, any>;
    affected_requirements?: string[];
    requires_decision?: boolean;
    assigned_decider_id?: string;
  }
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/human`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to submit human proposal');
  }
  return res.json();
}

export async function approveProposal(
  projectId: string,
  proposalId: string,
  decidedBy: string,
  manualReview: boolean = false
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/${proposalId}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decided_by: decidedBy, manual_review: manualReview }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to approve proposal');
  }
  return res.json();
}

export async function rejectProposal(
  projectId: string,
  proposalId: string,
  decidedBy: string,
  reason?: string
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/${proposalId}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decided_by: decidedBy, reason }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to reject proposal');
  }
  return res.json();
}

export async function redirectProposal(
  projectId: string,
  proposalId: string,
  decidedBy: string,
  instruction: string
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/${proposalId}/redirect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decided_by: decidedBy, instruction }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to redirect proposal');
  }
  return res.json();
}

export async function reconcileProposal(projectId: string, proposalId: string, requestedBy: string): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/${proposalId}/reconcile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requested_by: requestedBy }),
  });
  if (!res.ok) throw new Error('Failed to reconcile proposal');
  return res.json();
}

export async function reverifyProposal(projectId: string, proposalId: string): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/${proposalId}/reverify`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to re-verify proposal with NOVA');
  }
  return res.json();
}

export async function fetchProposalStats(projectId: string = getActiveProjectId()): Promise<ProposalStats> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/stats`);
  if (!res.ok) throw new Error('Failed to fetch proposal statistics');
  return res.json();
}

export async function fetchProposalConflictDetail(
  projectId: string = getActiveProjectId(),
  proposalId: string
): Promise<ProposalConflictDetail> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/${proposalId}/conflict`);
  if (!res.ok) throw new Error('Failed to fetch proposal conflict details');
  return res.json();
}

export async function resolveProposalConflict(
  projectId: string = getActiveProjectId(),
  proposalId: string,
  resolutionMode: 'reconcile_pixel' | 'keep_human' | 'custom_merge',
  decidedBy: string = 'alex',
  note?: string,
  customChanges?: any
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/${proposalId}/resolve-conflict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      resolution_mode: resolutionMode,
      decided_by: decidedBy,
      note,
      custom_changes: customChanges,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to resolve conflict');
  }
  return res.json();
}

export async function restartAgent(projectId: string, agentId: string): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/${agentId}/restart`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to restart agent');
  return res.json();
}

export async function getAgentContextPack(projectId: string, agentId: string, runId?: string): Promise<any> {
  const url = runId 
    ? `${API_BASE}/projects/${projectId}/agents/${agentId}/context-pack?run_id=${runId}`
    : `${API_BASE}/projects/${projectId}/agents/${agentId}/context-pack`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error('Failed to get context pack');
  return res.json();
}

export async function getAgentRuns(projectId: string, agentId: string): Promise<any[]> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/${agentId}/runs`);
  if (!res.ok) throw new Error('Failed to fetch agent runs');
  return res.json();
}

export async function getAgentRunContextPack(projectId: string, agentId: string, runId: string): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/${agentId}/runs/${runId}/context-pack`);
  if (!res.ok) throw new Error('Failed to fetch specific run context pack');
  return res.json();
}

export async function rebuildAgentContext(projectId: string, agentId: string, baseRunId?: string): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/${agentId}/context-pack/rebuild`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base_run_id: baseRunId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Failed to rebuild context' }));
    throw new Error(err.detail || 'Failed to rebuild context');
  }
  return res.json();
}

export async function resumeAgentExecution(
  projectId: string,
  agentId: string,
  baseRunId?: string,
  idempotencyKey?: string,
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/${agentId}/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base_run_id: baseRunId, idempotency_key: idempotencyKey }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Failed to resume agent' }));
    throw new Error(err.detail || 'Failed to resume agent');
  }
  return res.json();
}

export async function getAgentRecoveryHistory(projectId: string, agentId: string): Promise<any[]> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/${agentId}/recovery-history`);
  if (!res.ok) throw new Error('Failed to fetch recovery history');
  return res.json();
}

export async function getInterruptedTask(projectId: string, agentId: string): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/${agentId}/interrupted-task`);
  if (!res.ok) throw new Error('Failed to check interrupted task');
  return res.json();
}

export async function triggerPolicyProposal(projectId: string): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/propose-policy`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to trigger policy proposal');
  return res.json();
}

// ---------------------------------------------------------------------------
// GitHub Integration API Endpoints
// ---------------------------------------------------------------------------

export async function fetchGitHubStatus(projectId: string = getActiveProjectId()): Promise<GitHubConnectionStatus> {
  const res = await apiFetch(`${API_BASE}/github/status?project_id=${projectId}`);
  if (!res.ok) throw new Error('Failed to fetch GitHub status');
  return res.json();
}

export async function connectGitHubRepository(
  owner: string,
  repositoryName: string,
  defaultBranch: string = 'main',
  projectId: string = getActiveProjectId()
): Promise<GitHubConnectionStatus> {
  const res = await apiFetch(`${API_BASE}/github/connect?project_id=${projectId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      owner,
      repository_name: repositoryName,
      default_branch: defaultBranch,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to connect repository');
  }
  return res.json();
}

export async function disconnectGitHubRepository(projectId: string = getActiveProjectId()): Promise<any> {
  const res = await apiFetch(`${API_BASE}/github/disconnect?project_id=${projectId}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to disconnect repository');
  return res.json();
}

export async function fetchGitHubRepository(projectId: string = getActiveProjectId()): Promise<GitHubRepository> {
  const res = await apiFetch(`${API_BASE}/github/repository?project_id=${projectId}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to fetch repository details');
  }
  return res.json();
}

export async function fetchGitHubBranches(projectId: string = getActiveProjectId()): Promise<GitHubBranch[]> {
  const res = await apiFetch(`${API_BASE}/github/branches?project_id=${projectId}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to fetch branches');
  }
  return res.json();
}

export async function fetchGitHubCommits(
  branch?: string,
  projectId: string = getActiveProjectId()
): Promise<GitHubCommit[]> {
  const url = branch
    ? `${API_BASE}/github/commits?project_id=${projectId}&branch=${encodeURIComponent(branch)}`
    : `${API_BASE}/github/commits?project_id=${projectId}`;
  const res = await apiFetch(url);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to fetch commits');
  }
  return res.json();
}

export async function fetchGitHubPullRequests(
  state: string = 'all',
  projectId: string = getActiveProjectId()
): Promise<GitHubPullRequest[]> {
  const res = await apiFetch(`${API_BASE}/github/pull-requests?project_id=${projectId}&state=${state}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to fetch pull requests');
  }
  return res.json();
}

export async function refreshPullRequest(
  prNumber: number,
  projectId: string = getActiveProjectId()
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/github/pull-requests/${prNumber}/refresh?project_id=${projectId}`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to refresh pull request status');
  }
  return res.json();
}

export async function publishApprovedProposal(
  proposalId: string,
  decidedBy: string = 'alex',
  projectId: string = getActiveProjectId()
): Promise<PublishProposalResult> {
  const res = await apiFetch(
    `${API_BASE}/github/proposals/${proposalId}/publish?project_id=${projectId}&decided_by=${decidedBy}`,
    { method: 'POST' }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to publish proposal to GitHub');
  }
  return res.json();
}

export async function fetchGitHubContributions(projectId: string = getActiveProjectId()): Promise<GitHubContribution[]> {
  const res = await apiFetch(`${API_BASE}/github/contributions?project_id=${projectId}`);
  if (!res.ok) throw new Error('Failed to fetch contributions');
  return res.json();
}

export async function retryGitHubContribution(
  contributionId: string,
  projectId: string = getActiveProjectId()
): Promise<PublishProposalResult> {
  const res = await apiFetch(`${API_BASE}/github/contributions/${contributionId}/retry?project_id=${projectId}`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to retry contribution publishing');
  }
  return res.json();
}



// ==============================================================================
// PRUNE SEATBELT & WORKSHOP DEMO API CLIENTS (BIOS V2)
// ==============================================================================

export async function fetchPruneStatus(): Promise<PruneStatus> {
  const res = await apiFetch(`${API_BASE}/prune/status`);
  if (!res.ok) throw new Error('Failed to fetch Prune status');
  return res.json();
}

export async function runPruneWorkshopDemo(): Promise<PruneDemoTrace> {
  const res = await apiFetch(`${API_BASE}/prune/demo-receipt`, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to execute Prune workshop demo');
  }
  return res.json();
}

export async function fetchPruneReceipts(limit: number = 25): Promise<PruneMetadata[]> {
  const res = await apiFetch(`${API_BASE}/prune/receipts?limit=${limit}`);
  if (!res.ok) throw new Error('Failed to fetch Prune receipts');
  return res.json();
}

export async function verifyPruneReceipt(
  receipt: any,
  signature: string,
  publicKey: string
): Promise<{ verified: boolean; algorithm: string; public_key: string }> {
  const res = await apiFetch(`${API_BASE}/prune/verify-receipt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receipt, signature, public_key: publicKey }),
  });
  if (!res.ok) throw new Error('Failed to verify Prune receipt');
  return res.json();
}


// ==============================================================================
// OPENAGENTS CAPABILITIES: DELEGATIONS, APPROVALS, RESOURCES, MCP
// ==============================================================================

export async function fetchDelegations(projectId: string = getActiveProjectId()): Promise<Delegation[]> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/delegations`);
  if (!res.ok) throw new Error('Failed to fetch delegations');
  const data = await res.json();
  return Array.isArray(data) ? data : (data.delegations || []);
}

export async function createDelegation(
  projectId: string,
  payload: {
    source_agent: string;
    target_agent: string;
    task: string;
    scope?: string;
    acceptance_criteria?: string[];
    dependencies?: string[];
  }
): Promise<Delegation> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/delegations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to create delegation');
  }
  const data = await res.json();
  return data.delegation || data;
}

export async function triggerDemoDelegation(projectId: string = getActiveProjectId()): Promise<{
  delegation?: Delegation;
  pixel_proposal?: any;
  status: string;
}> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/delegations/demo-nova-to-pixel`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to trigger agent delegation');
  }
  return res.json();
}

export async function fetchApprovals(projectId: string = getActiveProjectId(), status?: string): Promise<ApprovalRequest[]> {
  const url = status
    ? `${API_BASE}/projects/${projectId}/approvals?status=${encodeURIComponent(status)}`
    : `${API_BASE}/projects/${projectId}/approvals`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error('Failed to fetch approvals');
  const data = await res.json();
  return Array.isArray(data) ? data : (data.approvals || []);
}

export async function resolveApproval(
  projectId: string,
  approvalId: string,
  payload: {
    decision: 'approved' | 'rejected' | 'redirected';
    decided_by: string;
    note?: string;
  }
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/approvals/${approvalId}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: payload.decision,
      decision: payload.decision,
      decided_by: payload.decided_by,
      note: payload.note,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to resolve approval request');
  }
  return res.json();
}

export async function fetchResources(
  projectId: string = getActiveProjectId(),
  resourceType?: string
): Promise<SharedResource[]> {
  const url = resourceType
    ? `${API_BASE}/projects/${projectId}/resources?resource_type=${encodeURIComponent(resourceType)}`
    : `${API_BASE}/projects/${projectId}/resources`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error('Failed to fetch resources');
  const data = await res.json();
  return Array.isArray(data) ? data : (data.resources || []);
}

export async function createResource(
  projectId: string,
  payload: {
    resource_type: string;
    title: string;
    description?: string;
    data: Record<string, any>;
    creator_id: string;
    creator_type?: 'human' | 'agent' | 'system';
  }
): Promise<SharedResource> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/resources`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to create resource');
  }
  const data = await res.json();
  return data.resource || data;
}

export async function fetchMCPTools(): Promise<MCPToolManifest[]> {
  const res = await apiFetch(`${API_BASE}/mcp/tools`);
  if (!res.ok) throw new Error('Failed to fetch MCP tools');
  const data = await res.json();
  return Array.isArray(data) ? data : (data.tools || []);
}

export async function callMCPTool(
  toolName: string,
  toolArgs: Record<string, any>,
  callerIdentity: string = 'alex',
  callerType: 'human' | 'agent' | 'system' = 'human',
  projectId: string = getActiveProjectId()
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/mcp/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      project_id: projectId,
      agent_id: callerIdentity,
      tool_name: toolName,
      arguments: toolArgs,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to execute MCP tool ${toolName}`);
  }
  const data = await res.json();
  return data.result !== undefined ? data.result : data;
}


// ---------------------------------------------------------------------------
// LedgerFlow Functional Expense Workflow API
// ---------------------------------------------------------------------------

export async function fetchExpenses(
  projectId: string = getActiveProjectId(),
  status?: string,
  category?: string
  ): Promise<{ total: number; expenses: any[]; metrics: any; approval_threshold: number }> {
  let url = `${API_BASE}/projects/${projectId}/expenses`;
  const params = new URLSearchParams();
  if (status) params.append('status', status);
  if (category) params.append('category', category);
  if (params.toString()) url += `?${params.toString()}`;

  const res = await apiFetch(url);
  if (!res.ok) throw new Error('Failed to fetch expenses');
  return res.json();
}

export async function submitExpense(
  projectId: string = getActiveProjectId(),
  data: {
    amount: number;
    currency?: string;
    category: string;
    description: string;
    expense_date: string;
    reference?: string;
    submitted_by?: string;
  }
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/expenses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to submit expense');
  }
  return res.json();
}

export async function decideExpense(
  projectId: string = getActiveProjectId(),
  expenseId: string,
  decision: 'approved' | 'rejected',
  decidedBy: string,
  reason?: string
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/expenses/${expenseId}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision, decided_by: decidedBy, reason }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to ${decision} expense`);
  }
  return res.json();
}

export async function fetchExpenseMetrics(projectId: string = getActiveProjectId()): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/expenses/metrics`);
  if (!res.ok) throw new Error('Failed to fetch expense metrics');
  return res.json();
}

export async function analyseProductPrompt(
  prompt: string,
  constraints?: string,
  submitterId: string = 'alex',
    projectId: string = getActiveProjectId(),
    referenceNotes?: string[]
): Promise<{ status: string; message: string; prd: any }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/prd/analyse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, constraints, submitter_id: submitterId, reference_materials: referenceNotes }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to analyse product prompt with NOVA');
  }
  return res.json();
}

export async function fetchLatestPRD(projectId: string = getActiveProjectId()): Promise<{ prd: any }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/prd/latest`);
  if (!res.ok) throw new Error('Failed to fetch latest PRD');
  return res.json();
}

export async function updatePRD(
  prdId: string,
  updates: any,
  projectId: string = getActiveProjectId()
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/prd/${prdId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to update PRD');
  }
  return res.json();
}

export async function confirmPRD(
  prdId: string,
  confirmedBy: string = 'alex',
  note?: string,
  projectId: string = getActiveProjectId()
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/prd/${prdId}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmed_by: confirmedBy, note }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to confirm PRD');
  }
  return res.json();
}

export async function fetchLatestPlan(projectId: string = getActiveProjectId()): Promise<{ plan: any }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/prd/plan/latest`);
  if (!res.ok) throw new Error('Failed to fetch latest implementation plan');
  return res.json();
}

export async function fetchWorkflowStage(projectId: string = getActiveProjectId()): Promise<{ stage: any; stages: any[] }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/prd/workflow/stage`);
  if (!res.ok) throw new Error('Failed to fetch workflow stage');
  return res.json();
}

export async function loadDemoScenario(): Promise<any> {
  const res = await apiFetch(`${API_BASE}/demo/load-scenario`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Failed to load demo scenario');
  return res.json();
}

export async function fetchConversations(projectId: string = getActiveProjectId()): Promise<Conversation[]> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/conversations`);
  if (!res.ok) throw new Error('Failed to fetch conversations');
  return res.json();
}

export async function createConversation(
  projectId: string = getActiveProjectId(),
  payload: {
    title: string;
    conversation_type?: string;
    created_by: string;
    participants?: string[];
    associated_task_id?: string;
  }
): Promise<Conversation> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/conversations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to create conversation');
  }
  return res.json();
}

export async function fetchConversation(
  projectId: string = getActiveProjectId(),
  conversationId: string
): Promise<Conversation> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/conversations/${conversationId}`);
  if (!res.ok) throw new Error('Failed to fetch conversation');
  return res.json();
}

export async function fetchConversationMessages(
  projectId: string = getActiveProjectId(),
  conversationId: string,
  limit: number = 50
): Promise<ChatMessage[]> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/conversations/${conversationId}/messages?limit=${limit}`);
  if (!res.ok) throw new Error('Failed to fetch conversation messages');
  return res.json();
}

export async function sendChatMessage(
  projectId: string = getActiveProjectId(),
  conversationId: string,
  payload: {
    sender_id: string;
    message_content: string;
    recipient: string;
    related_task_id?: string;
  }
): Promise<{ status: string; human_message: ChatMessage; agent_responses: ChatMessage[] }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to send chat message');
  }
  return res.json();
}

export async function markConversationRead(
  projectId: string = getActiveProjectId(),
  conversationId: string,
  participantId: string
): Promise<{ status: string }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/conversations/${conversationId}/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participant_id: participantId }),
  });
  if (!res.ok) throw new Error('Failed to mark conversation read');
  return res.json();
}


export async function confirmProposalRequirements(
  projectId: string = getActiveProjectId(),
  proposalId: string,
  confirmedBy: string = 'alex',
  note?: string
): Promise<Proposal> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/proposals/${proposalId}/confirm_requirements`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmed_by: confirmedBy, note }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to confirm requirements');
  }
  return res.json();
}


export async function getRequirementHistory(
  projectId: string,
  requirementKey: string
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/requirements/${requirementKey}/history`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to fetch requirement history');
  }
  return res.json();
}

export async function retrieveContextAdhoc(
  projectId: string,
  agentId: string,
  taskDescription: string,
  targetSections?: string[],
  affectedRequirements?: string[]
): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/context/retrieve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agent_id: agentId,
      task_description: taskDescription,
      target_sections: targetSections,
      affected_requirements: affectedRequirements,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to retrieve context');
  }
  return res.json();
}



export async function fetchChatWorkflowStage(projectId: string = getActiveProjectId()): Promise<WorkflowStageInfo> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/workflow-stage`);
  if (!res.ok) throw new Error('Failed to fetch chat workflow stage');
  return res.json();
}

export async function syncChatWorkflowStage(projectId: string = getActiveProjectId()): Promise<WorkflowStageInfo> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/workflow-stage/sync`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Failed to sync chat workflow stage');
  return res.json();
}

// =============================================================================
// Production SaaS Config, Profile, Teams, Invitations, Dynamic Projects & Artifacts
// =============================================================================

export async function fetchRuntimeConfig(): Promise<RuntimeConfig> {
  const res = await fetch(`${API_BASE}/config`);
  if (!res.ok) throw new Error('Failed to load runtime configuration');
  return res.json();
}

export async function fetchMe(): Promise<AuthMeResponse> {
  const res = await apiFetch(`${API_BASE}/auth/me`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to load user profile');
  }
  return res.json();
}

export async function updateMyProfile(payload: {
  full_name?: string;
  display_name?: string;
  job_title?: string;
  avatar_url?: string;
  preferences?: Record<string, any>;
}): Promise<{ profile: UserProfile }> {
  const res = await apiFetch(`${API_BASE}/auth/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to update profile');
  }
  return res.json();
}

export async function fetchNotifications(unreadOnly: boolean = false): Promise<{ notifications: UserNotification[] }> {
  const res = await apiFetch(`${API_BASE}/auth/notifications?unread_only=${unreadOnly}`);
  if (!res.ok) throw new Error('Failed to load notifications');
  return res.json();
}

export async function markNotificationRead(notifId: string): Promise<void> {
  await apiFetch(`${API_BASE}/auth/notifications/${notifId}/read`, { method: 'POST' });
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiFetch(`${API_BASE}/auth/notifications/read-all`, { method: 'POST' });
}

export async function fetchTeams(): Promise<{ teams: TeamSummary[] }> {
  const res = await apiFetch(`${API_BASE}/teams`);
  if (!res.ok) throw new Error('Failed to fetch teams');
  return res.json();
}

export async function createTeam(payload: { name: string; description?: string }): Promise<{ team: TeamSummary }> {
  const res = await apiFetch(`${API_BASE}/teams`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to create team');
  }
  return res.json();
}

export async function fetchTeamDetail(teamId: string): Promise<TeamDetailResponse> {
  const res = await apiFetch(`${API_BASE}/teams/${teamId}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to load team details');
  }
  return res.json();
}

export async function updateTeam(teamId: string, payload: { name?: string; description?: string }): Promise<{ team: TeamSummary }> {
  const res = await apiFetch(`${API_BASE}/teams/${teamId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to update team');
  }
  return res.json();
}

export async function deleteTeam(teamId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/teams/${teamId}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to archive team');
  }
}

export async function createTeamInvitation(teamId: string, email: string, role: TeamRole): Promise<{ invitation: TeamInvitation }> {
  const res = await apiFetch(`${API_BASE}/teams/${teamId}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, role }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to send invitation');
  }
  return res.json();
}

export async function revokeTeamInvitation(teamId: string, invitationId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/teams/${teamId}/invitations/${invitationId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to revoke invitation');
}

export async function fetchPendingInvitations(): Promise<{ invitations: TeamInvitation[] }> {
  const res = await apiFetch(`${API_BASE}/invitations/pending`);
  if (!res.ok) throw new Error('Failed to fetch pending invitations');
  return res.json();
}

export async function inspectInvitation(token: string): Promise<{ invitation: TeamInvitation }> {
  const res = await apiFetch(`${API_BASE}/invitations/${token}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Invitation is invalid or expired');
  }
  return res.json();
}

export async function acceptInvitation(token: string): Promise<{ team_id: string; team_name: string; role: TeamRole }> {
  const res = await apiFetch(`${API_BASE}/invitations/${token}/accept`, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Could not accept invitation');
  }
  return res.json();
}

export async function declineInvitation(token: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/invitations/${token}/decline`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to decline invitation');
}

export async function updateTeamMemberRole(teamId: string, userId: string, role: TeamRole): Promise<void> {
  const res = await apiFetch(`${API_BASE}/teams/${teamId}/members/${userId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to update member role');
  }
}

export async function removeTeamMember(teamId: string, userId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/teams/${teamId}/members/${userId}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to remove member');
  }
}

export async function fetchProjects(teamId?: string): Promise<{ projects: ProjectInfo[] }> {
  const qs = teamId ? `?team_id=${encodeURIComponent(teamId)}` : '';
  const res = await apiFetch(`${API_BASE}/projects${qs}`);
  if (!res.ok) throw new Error('Failed to fetch projects');
  return res.json();
}

export async function createProject(payload: {
  team_id: string;
  name: string;
  description?: string;
  problem_statement?: string;
  target_users?: string;
  product_goals?: string[];
  project_type?: string;
  template_key?: 'blank' | 'ledgerflow';
  selected_agents?: string[];
  approval_threshold_usd?: number;
  requirements?: Array<{ title: string; value: any }>;
}): Promise<{ project: ProjectInfo }> {
  const res = await apiFetch(`${API_BASE}/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to create project');
  }
  return res.json();
}

export async function updateProject(projectId: string, payload: Partial<ProjectInfo>): Promise<{ project: ProjectInfo }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to update project');
  }
  return res.json();
}

export async function deleteProject(projectId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to archive project');
  }
}

export async function createRequirement(projectId: string, payload: {
  requirement_key?: string;
  title: string;
  value: any;
}): Promise<any> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/requirements`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to add requirement');
  }
  return res.json();
}

export async function fetchAgentConfigs(projectId: string): Promise<{ configs: AgentConfigItem[] }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/config`);
  if (!res.ok) throw new Error('Failed to load agent configurations');
  return res.json();
}

export async function updateAgentConfig(
  projectId: string,
  agentId: string,
  payload: Partial<AgentConfigItem>
): Promise<{ config: AgentConfigItem }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/agents/config/${agentId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to update agent configuration');
  }
  return res.json();
}

export async function fetchProjectArtifacts(projectId: string): Promise<{ artifacts: ProjectArtifact[] }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/artifacts`);
  if (!res.ok) throw new Error('Failed to fetch artifacts');
  return res.json();
}

export async function createProjectArtifact(
  projectId: string,
  payload: {
    artifact_type: string;
    title: string;
    format: string;
    content: string;
    structured_data?: Record<string, any>;
    change_summary?: string;
  }
): Promise<{ artifact: ProjectArtifact }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/artifacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to create artifact');
  }
  return res.json();
}

export async function fetchArtifactWithVersions(
  projectId: string,
  artifactId: string
): Promise<{ artifact: ProjectArtifact; versions: ArtifactVersionItem[] }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/artifacts/${artifactId}`);
  if (!res.ok) throw new Error('Failed to load artifact versions');
  return res.json();
}

export async function updateProjectArtifact(
  projectId: string,
  artifactId: string,
  payload: { title?: string; content?: string; structured_data?: Record<string, any>; status?: string; change_summary?: string }
): Promise<{ artifact: ProjectArtifact }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/artifacts/${artifactId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to update artifact');
  }
  return res.json();
}

export async function restoreArtifactVersion(
  projectId: string,
  artifactId: string,
  version: number
): Promise<{ artifact: ProjectArtifact }> {
  const res = await apiFetch(`${API_BASE}/projects/${projectId}/artifacts/${artifactId}/restore/${version}`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to restore artifact version');
  }
  return res.json();
}

