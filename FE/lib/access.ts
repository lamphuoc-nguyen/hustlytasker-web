import type { AccessPermission, AccessPermissionView, MyAccessResponse, ProfileRole, UserRole, WorkspaceRole } from "@/lib/api"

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

// ---- Video review R0 (SPEC.md §4 common plumbing): per-person access, read from `useActiveWorkspace().access` ----
// The server is the gate (R2/R3 enforce these on every route); these only decide what to show. Unknown access (still
// loading, or failed) shows nothing extra. `canManageWorkspace` keeps gating everything that is not D1/D6.

/** The three D6 views. */
export type AccessView = "WORKLOAD" | "CALENDAR" | "ANALYTICS"

/** The three D1 edits. */
export type AccessEdit = "BRIEF" | "LINKS" | "CONTACTS"

function permission(access: MyAccessResponse | null | undefined, key: AccessPermission): AccessPermissionView | null {
  return access?.permissions?.[key] ?? null
}

/** Whether a scope reaches records of `clientId` (its list is already expanded through sub-projects by the server). */
function covers(view: AccessPermissionView | null, clientId: number): boolean {
  if (!view) return false
  switch (view.mode) {
    case "WORKSPACE":
      return true
    case "PROJECTS":
      return view.clientIds.includes(clientId)
    case "OWN":
      // Own tasks, optionally bounded to projects; the assignee half is the server's.
      return view.clientIds.length === 0 || view.clientIds.includes(clientId)
    default:
      return false
  }
}

/** The view is not OFF for the caller (OWN, PROJECTS or WORKSPACE all open it, each with its own data). */
export function canSeeView(access: MyAccessResponse | null | undefined, view: AccessView): boolean {
  const p = permission(access, `VIEW_${view}`)
  return p !== null && p.mode !== "OFF"
}

/** The caller may edit this project's Brief / Links / Client contacts (D1). */
export function canEdit(access: MyAccessResponse | null | undefined, kind: AccessEdit, clientId: number): boolean {
  return covers(permission(access, `EDIT_${kind}`), clientId)
}

/**
 * The caller may see money on records of `clientId`; without a `clientId`, money across the whole workspace (what the
 * Finance pages and the export need).
 */
export function canSeeMoney(access: MyAccessResponse | null | undefined, clientId?: number): boolean {
  const p = permission(access, "VIEW_MONEY")
  if (clientId === undefined) return p?.mode === "WORKSPACE"
  return covers(p, clientId)
}
