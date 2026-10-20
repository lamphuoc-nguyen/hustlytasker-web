"use client"

import { TriangleAlert } from "lucide-react"

import { ApiError, getMemberUnpaidPay } from "@/lib/api"
import type { MemberUnpaidPayPeriod, MemberUnpaidPayResponse } from "@/lib/api"
import { formatMoney } from "@/lib/currency"
import { periodStatusLabel } from "@/lib/payroll-periods"
import { cn } from "@/lib/utils"

/** `WORKSPACE_MEMBER_NOT_FOUND` — the person isn't a member of that workspace: nothing to check there. */
const NOT_A_MEMBER = 1117

/** One workspace where the person still has Completed work not paid yet. */
export interface WorkspaceUnpaidPay {
  workspaceId: string
  workspaceName: string
  unpaid: MemberUnpaidPayResponse
}

export interface UnpaidPayCheck {
  /** Only the workspaces with something unpaid (`hasUnpaidPay`). */
  owed: WorkspaceUnpaidPay[]
  /** Workspaces that couldn't be checked (no admin access there, a network error…) — by name. */
  unchecked: string[]
}

/**
 * Payroll period round C (plan §5 H2, contract §4.6) — the pre-check before removing someone: their Completed work not
 * paid yet, per workspace. Removing is never refused because of it (they stay payable from the period); the confirm
 * step only says so. Someone who isn't a member of a workspace (1117) has nothing there.
 */
export async function checkMemberUnpaidPay(
  workspaces: readonly { id: string; name: string }[],
  userId: string,
): Promise<UnpaidPayCheck> {
  const results = await Promise.allSettled(workspaces.map((ws) => getMemberUnpaidPay(ws.id, userId)))
  const owed: WorkspaceUnpaidPay[] = []
  const unchecked: string[] = []
  results.forEach((result, index) => {
    const ws = workspaces[index]
    if (result.status === "fulfilled") {
      if (result.value.data.hasUnpaidPay) owed.push({ workspaceId: ws.id, workspaceName: ws.name, unpaid: result.value.data })
      return
    }
    const err = result.reason
    if (err instanceof ApiError && err.code === NOT_A_MEMBER) return
    unchecked.push(ws.name)
  })
  return { owed, unchecked }
}

function tasks(count: number) {
  return `${count} completed ${count === 1 ? "task" : "tasks"}`
}

/**
 * "Mia has 3 completed tasks not paid yet (1.550.000 đ). They will still be paid from the period — remove anyway?" The amount
 * is left out when the server sends none (round D: a workspace admin who isn't a team admin gets the counts only).
 */
export function unpaidPaySentence(name: string, check: UnpaidPayCheck, showWorkspaces = false): string | null {
  if (check.owed.length === 0) return null
  const taskCount = check.owed.reduce((sum, w) => sum + w.unpaid.taskCount, 0)
  const amounts = check.owed.map((w) => w.unpaid.amountVnd)
  const amount = amounts.every((a): a is number => a != null)
    ? ` (${formatMoney(amounts.reduce((sum, a) => sum + a, 0), "VND")})`
    : ""
  const where = showWorkspaces ? ` in ${check.owed.map((w) => w.workspaceName).join(", ")}` : ""
  return `${name} has ${tasks(taskCount)} not paid yet${amount}${where}. They will still be paid from the period — remove anyway?`
}

/** "September 2026 · Locked" / "Without a period". */
function periodLine(period: MemberUnpaidPayPeriod) {
  if (period.status === "NONE" || !period.periodId) return "Without a period"
  const status = periodStatusLabel(period.status)
  return `${period.periodName ?? "Unknown period"}${status ? ` · ${status}` : ""}`
}

/**
 * The warning a remove confirmation shows: the sentence above and, per period, how many tasks and how much (bonuses are
 * not counted). Says too when some workspace couldn't be checked. Renders nothing when nothing is owed or unknown.
 */
export function UnpaidPayWarning({
  name,
  check,
  showWorkspaces = false,
  className,
}: {
  name: string
  check: UnpaidPayCheck
  /** Name each workspace (removing someone from a whole team). */
  showWorkspaces?: boolean
  className?: string
}) {
  const sentence = unpaidPaySentence(name, check, showWorkspaces)
  if (!sentence && check.unchecked.length === 0) return null
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-800 dark:text-amber-300",
        className,
      )}
    >
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="flex min-w-0 flex-col gap-1.5">
        {sentence && <p className="font-medium">{sentence}</p>}
        {check.owed.length > 0 && (
          <ul className="flex flex-col gap-0.5 text-xs">
            {check.owed.flatMap((w) =>
              w.unpaid.periods.map((period) => (
                <li key={`${w.workspaceId}:${period.periodId ?? "none"}`} className="flex flex-wrap gap-x-1.5">
                  {showWorkspaces && <span className="font-medium">{w.workspaceName}:</span>}
                  <span>{periodLine(period)}</span>
                  <span className="tabular-nums">
                    — {tasks(period.taskCount)}
                    {period.amountVnd != null ? `, ${formatMoney(period.amountVnd, "VND")}` : ""}
                  </span>
                </li>
              )),
            )}
          </ul>
        )}
        {check.unchecked.length > 0 && (
          <p className="text-xs">
            Couldn&apos;t check unpaid pay in {check.unchecked.join(", ")}. Check the Salary page there before removing.
          </p>
        )}
      </div>
    </div>
  )
}
