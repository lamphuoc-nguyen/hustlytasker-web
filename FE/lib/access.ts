import type { ProfileRole, UserRole, WorkspaceRole } from "@/lib/api"

/**
 * Dashboard PAGE visibility is split in two tiers by the account's global
 * `UserRole`:
 *  - `ADMIN` sees every page in the nav.
 *  - everyone else (`USER`, `AGENCY_ADMIN`, `LOCKED`, `CLIENT`) gets a
 *    restricted set — this is a product-level decision, not tied to any
 *    single backend permission check (most of the pages it hides have no
 *    backend endpoint at all yet).
 */
export function hasFullAccess(role: UserRole): boolean {
  return role === "ADMIN"
}

/**
 * Workspace-scoped ACTIONS (invite/remove members, toggle the marketplace,
 * create/assign tasks, ...) are authorized by the backend on `WorkspaceRole`
 * for the specific active workspace — a completely different axis from
 * `UserRole` above. Mirrors the `isAdmin` check backend services use
 * (e.g. `TaskTransitionGuard.ensureCallerAllowed`, `WorkspaceServiceImpl`).
 */
export function canManageWorkspace(role: WorkspaceRole | null): boolean {
  return role === "OWNER" || role === "ADMIN"
}

/**
 * Payroll writes — creating, locking or closing a period, recording pay — are PAYROLL-WRITE on the server: a workspace
 * OWNER/ADMIN who is also a team (Profile) OWNER/ADMIN. The team role is unknown (null) outside the caller's own
 * profiles; then the server decides (1102 if not).
 */
export function canWritePayroll(workspaceRole: WorkspaceRole | null, profileRole: ProfileRole | null | undefined): boolean {
  return canManageWorkspace(workspaceRole) && (profileRole == null || profileRole === "OWNER" || profileRole === "ADMIN")
}
