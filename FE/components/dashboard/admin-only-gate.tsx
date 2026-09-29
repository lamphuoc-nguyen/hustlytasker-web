"use client"

import Link from "next/link"
import { ShieldAlert } from "lucide-react"

import { canManageWorkspace, hasFullAccess } from "@/lib/access"
import { HOME_PATH } from "@/lib/routes"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { PageError } from "@/components/errors/page-error"

/**
 * Wraps a page that's only meant for full-access accounts (`UserRole.ADMIN`).
 * Restricted accounts (USER, AGENCY_ADMIN, LOCKED, CLIENT) get a plain
 * "no access" notice instead of the page content — this mirrors the sidebar
 * hiding the link, for anyone who reaches the URL directly.
 *
 * Pass `allowWorkspaceManager` to also let through the OWNER/ADMIN of the
 * *active workspace* (`WorkspaceRole`), not just the global `UserRole.ADMIN`.
 * Note this isn't a substitute for a page's own backend authorization — e.g.
 * Salary's data read is guarded Profile-ADMIN+ server-side, a separate
 * hierarchy from WorkspaceRole, so a workspace OWNER who isn't a Profile
 * admin can still see the link but hit a permission error on the page.
 */
export default function AdminOnlyGate({
  children,
  allowWorkspaceManager = false,
  allowTeamAdmin = false,
}: {
  children: React.ReactNode
  allowWorkspaceManager?: boolean
  /** Also let through the OWNER/ADMIN of the active team (`ProfileRole`), for pages guarded at team level. */
  allowTeamAdmin?: boolean
}) {
  const { user, loading, error } = useCurrentUser()
  const { profile, workspaceRole, loading: workspaceLoading } = useActiveWorkspace()

  if (loading || ((allowWorkspaceManager || allowTeamAdmin) && workspaceLoading)) {
    return <p className="text-sm text-muted-foreground">Loading...</p>
  }

  if (error || !user) {
    return <PageError message={error ?? "Failed to load your account."} />
  }

  const allowed =
    hasFullAccess(user.role) ||
    (allowWorkspaceManager && canManageWorkspace(workspaceRole)) ||
    (allowTeamAdmin && (profile?.role === "OWNER" || profile?.role === "ADMIN"))

  if (!allowed) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-6 py-12 text-center"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <ShieldAlert className="h-5 w-5" strokeWidth={2.5} />
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-foreground">This page isn&apos;t available on your account</h2>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
            Ask a workspace admin if you need access.
          </p>
        </div>
        <Link
          href={HOME_PATH}
          className="mt-2 text-sm font-semibold text-foreground underline underline-offset-2 hover:text-muted-foreground"
        >
          Back to Dashboard
        </Link>
      </div>
    )
  }

  return <>{children}</>
}
