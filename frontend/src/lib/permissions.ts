/**
 * Shared role & identity permission helpers supporting both:
 * - Local Demo Mode (`demo-ledgerflow` with Alex/Maya)
 * - Production Multi-Tenant SaaS Mode (`owner`, `admin`, `member`, `viewer`)
 */

export function isDemoLedgerflowActive(): boolean {
  return (
    localStorage.getItem('coframe_demo_mode') === '1' &&
    localStorage.getItem('coframe_active_project_id') === 'demo-ledgerflow'
  );
}

export function getStoredUserRole(): string {
  return (localStorage.getItem('coframe_user_role') || '').toLowerCase();
}

export function getDisplayUserName(identity: string | null): string {
  if (identity === 'alex') return 'Alex';
  if (identity === 'maya') return 'Maya';
  return localStorage.getItem('coframe_user_display_name') || 'Collaborator';
}

export function getDisplayUserRoleLabel(identity: string | null): string {
  if (identity === 'alex') return 'Founder / Decision Owner';
  if (identity === 'maya') return 'Product Designer';
  const role = getStoredUserRole();
  if (role === 'owner') return 'Team Owner';
  if (role === 'admin') return 'Team Admin';
  if (role === 'viewer') return 'Viewer (Read-only)';
  return 'Team Member';
}

export function canPerformStrategicApproval(identity: string | null, explicitRole?: string | null): boolean {
  if (isDemoLedgerflowActive()) {
    return identity === 'alex';
  }
  const role = (explicitRole || getStoredUserRole()).toLowerCase();
  if (role === 'owner' || role === 'admin') return true;
  return identity === 'alex';
}

export function canCollaborateEdit(explicitRole?: string | null): boolean {
  if (isDemoLedgerflowActive()) return true;
  const role = (explicitRole || getStoredUserRole()).toLowerCase();
  return role !== 'viewer';
}
