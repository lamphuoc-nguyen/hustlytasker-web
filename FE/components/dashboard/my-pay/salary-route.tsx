"use client"

import { Lock } from "lucide-react"

import { canWritePayroll } from "@/lib/access"
import type { WorkspaceRole } from "@/lib/api"
import { canReadPayroll } from "@/lib/payroll-access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import MyPayView from "@/components/dashboard/my-pay/my-pay-view"
import SalaryView from "@/components/dashboard/salary-view"
import { BOARD_ROLE_WORDS } from "@/components/dashboard/top-bar-role"
import { NoProfile, NoWorkspace, WorkspaceError } from "@/components/dashboard/workspace-gate"
import { PageError } from "@/components/errors/page-error"
import { HelpTip } from "@/components/ui/help-tip"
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
 * What the read-only Salary page tells its reader, behind one (?). Every control named here is a payroll write behind
 * the server's `PayrollAccessGuard.requireWriter` (folder OWNER/ADMIN): create/rename/delete period, Lock ("Calculate
 * bonuses"), Unlock ("Revert bonuses"), Close, record/revert payment, add/remove adjustment, payout currency; and "Assign
 * period" for tasks without one (`TaskBulkServiceImpl.setPeriod`, folder ADMIN+). The bonus tiers card on the same page
 * is the agency's (`BonusConfigServiceImpl`: agency OWNER/ADMIN), so the last line says whose rule it follows.
 */
export const READ_ONLY_SALARY_TIP = [
  "As an agency Owner or Admin with Money on the whole folder, you can read everyone's pay here.",
  "New, renamed or deleted periods, giving tasks a period, Calculate bonuses, Revert bonuses, Close period, payments, " +
    "adjustments and payout currencies also need a Supervisor or Owner role in this folder, so those controls aren't " +
    "shown to you.",
  "Bonus tiers belong to the agency: its Owners and Admins set them.",
]

/**
 * CO-40 B: the state line above a Salary page whose folder payroll its reader can't change. Every one of those write
 * controls is already hidden by the page itself (`SalaryView` passes `canWritePayroll(workspaceRole, profile.role)` to
 * each of them, the same rule the route reads here); this says so, and why. It names the folder's payroll only: the
 * agency's bonus tiers on the same page follow their own server rule (agency Owner/Admin). Role words are display text
 * for the folder role the API sent.
 */
function ReadOnlySalaryNote({ folderName, workspaceRole }: { folderName: string | null; workspaceRole: WorkspaceRole | null }) {
  const role = workspaceRole ? BOARD_ROLE_WORDS[workspaceRole] : null
  return (
    <div
      role="note"
      aria-label="This folder's payroll is read-only for you"
      className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-card px-3 py-2"
    >
      <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="type-body font-semibold text-foreground">Read-only</span>
      <span className="type-meta text-muted-foreground">
        {role ? `You're ${role === "Editor" ? "an" : "a"} ${role} in ${folderName ?? "this folder"}. ` : ""}
        Changing this folder&apos;s periods, payments and adjustments needs a Supervisor or Owner role in it.
      </span>
      <HelpTip topic="read-only Salary" content={READ_ONLY_SALARY_TIP} />
    </div>
  )
}

/**
 * `/dashboard/salary` (owner decision D2, plan §8.1/§8.4): decides who sees what BEFORE anything payroll-wide mounts.
 *
 * - Salary reader (`canReadPayroll`: agency OWNER/ADMIN with Money on the whole folder, the server's
 *   `requirePayrollReader`) → the full Salary page. CO-40 B (owner-approved page-gate change): this no longer also needs a
 *   folder Supervisor/Owner role to open. A reader who isn't one gets the page read-only: the page hides every write
 *   control by `canWritePayroll` (the server's `requireWriter`: folder OWNER/ADMIN + agency OWNER/ADMIN), and a state
 *   line says so. No server check changes.
 * - Everyone else → My pay, their own figures only. Never a lock, never a refusal.
 * - Not known yet → a skeleton (or, when the access read failed, an error with Retry): never a reader's view first.
 */
export default function SalaryRoute() {
  const {
    profile,
    workspaceId,
    workspaceRole,
    workspaces,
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
        message="We couldn't check what you can see in this folder."
        onRetry={refreshAccess}
      />
    )
  }
  if (!reader) return <MyPayView />

  // The same input SalaryView hands its controls, so the line and the hidden controls never disagree.
  if (canWritePayroll(workspaceRole, profile.role)) return <SalaryView />
  const folderName = workspaces?.find((w) => w.id === workspaceId)?.name ?? null
  return (
    <div className="flex flex-col gap-4">
      <ReadOnlySalaryNote folderName={folderName} workspaceRole={workspaceRole} />
      <SalaryView />
    </div>
  )
}
