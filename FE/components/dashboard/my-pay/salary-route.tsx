"use client"

import { canReadPayroll } from "@/lib/payroll-access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import MyPayView from "@/components/dashboard/my-pay/my-pay-view"
import SalaryView from "@/components/dashboard/salary-view"
import { NoProfile, NoWorkspace, WorkspaceError } from "@/components/dashboard/workspace-gate"
import { PageError } from "@/components/errors/page-error"
import { Skeleton } from "@/components/ui/skeleton"

function RouteSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-8 w-40" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-40" />
    </div>
  )
}

/**
 * `/dashboard/salary` (owner decision D2, plan §8.1/§8.4): decides who sees what BEFORE anything payroll-wide mounts.
 *
 * - Salary reader (`canReadPayroll`: agency OWNER/ADMIN with Money on the whole board, the server's
 *   `requirePayrollReader`) → the full Salary page behind the same gate as before.
 * - Everyone else → My pay, their own figures only. Never a lock, never a refusal.
 * - Not known yet → a skeleton (or, when the access read failed, an error with Retry): never a reader's view first.
 */
export default function SalaryRoute() {
  const {
    profile,
    workspaceId,
    access,
    accessLoading,
    refreshAccess,
    loading,
    error,
    reload,
  } = useActiveWorkspace()

  if (loading) return <RouteSkeleton />
  if (error) return <WorkspaceError message={error} onRetry={reload} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  const reader = canReadPayroll({ profileRole: profile.role, access })
  if (reader === "unknown") {
    if (accessLoading) return <RouteSkeleton />
    return (
      <PageError
        title="Couldn't load this page"
        message="We couldn't check what you can see on this board."
        onRetry={refreshAccess}
      />
    )
  }
  if (reader) {
    return (
      <AdminOnlyGate allowWorkspaceManager>
        <SalaryView />
      </AdminOnlyGate>
    )
  }
  return <MyPayView />
}
