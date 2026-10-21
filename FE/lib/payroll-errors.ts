import { apiErrorCode, apiErrorMessage, apiCodeMessage } from "@/lib/api-error-messages"

/**
 * Where a payroll call failed. Several payroll codes mean different things per action (contract ka-api-contract.md
 * §1-§4, §7) — 1197 is "already locked" on Lock but "closed for good" on Unlock — so the screens word them per action.
 */
export type PayrollAction =
  | "createPeriod"
  | "renamePeriod"
  | "deletePeriod"
  /** "Calculate bonuses" (Lock). */
  | "lock"
  /** "Revert bonuses" (Unlock). */
  | "unlock"
  | "close"
  | "recordPayment"
  | "revertPayment"
  | "adjustment"
  | "deleteAdjustment"
  | "bonusTiers"
  | "payoutCurrency"
  /** Moving a task to another period (task field, bulk bar, "Assign period"). */
  | "taskPeriod"
  /** A task's status move (Completed, reopen, cancel, restore) inside a locked period. */
  | "taskStatus"
  /** A task's money (value / wage / pricing) in a locked, closed or paid period. */
  | "taskMoney"

const BY_ACTION: Partial<Record<PayrollAction, Readonly<Record<number, string>>>> = {
  lock: {
    1197: "This period's bonuses were already calculated. Reload to see it.",
    1199: "Nothing to lock yet: no completed task with an editor and no adjustment in this period.",
    1202: "Someone else is calculating this period's bonuses. Reload in a moment.",
    1348: "A task of this period is already in another period's payroll, so bonuses can't be calculated here.",
    1357: "This period already has a recorded payment, so its bonuses can't be calculated.",
  },
  unlock: {
    1197: "A closed period can't be reopened.",
    1355: "This period is already open.",
    1357: "Revert the recorded payments first, or remove the adjustment another period made against this one.",
  },
  close: {
    1197: "This period is already closed.",
    1355: "Calculate bonuses first, then close the period.",
    1603: "The period chosen for the unfinished tasks wasn't found. Reload and pick another one.",
    1604: "Pick an open period to move the unfinished tasks to.",
  },
  recordPayment: {
    1199: "There's nothing to pay this person in this period.",
    1200: "The computed base is negative. Record a base of 0 or more, with a reason.",
    1355: "Calculate bonuses first to lock the period, then record payments.",
  },
  adjustment: {
    404: "The task this adjustment makes up for wasn't found. Reload the changes after lock.",
    1200: "The amount can't be 0.",
    1594: "This change was already made up for. Remove that adjustment first.",
    1604: "Adjustments go into an open period. Pick or create an open period.",
  },
  deleteAdjustment: {
    404: "This adjustment wasn't found. Reload the period.",
    1604: "Adjustments can only be removed while their period is open.",
  },
  bonusTiers: {
    1102: "Only the agency's Owner or Admins can change bonus tiers.",
  },
  taskPeriod: {
    1126: "Only the folder's Owners and Supervisors can change a task's period.",
    1604: "A task can only move into an open payroll period, and never out of a locked one or out of a closed one that paid it.",
  },
  taskStatus: {
    1197: "This task's payroll period doesn't allow this change. If the period is locked, revert its bonuses first. If it's closed and didn't pay this task, move the task to an open period first.",
  },
  taskMoney: {
    1197: "This task's payroll period is locked or closed, so its pay can't change.",
  },
}

/** English text for a payroll code in the context of `action`, else the shared text, else `fallback`. */
export function payrollCodeMessage(code: number | null | undefined, action: PayrollAction, fallback: string): string {
  if (code == null) return fallback
  return BY_ACTION[action]?.[code] ?? apiCodeMessage(code, fallback)
}

/** English message for a failed payroll call — never the server's Vietnamese text. */
export function payrollErrorMessage(err: unknown, action: PayrollAction, fallback: string): string {
  const code = apiErrorCode(err)
  const specific = code !== undefined ? BY_ACTION[action]?.[code] : undefined
  return specific ?? apiErrorMessage(err, fallback)
}
