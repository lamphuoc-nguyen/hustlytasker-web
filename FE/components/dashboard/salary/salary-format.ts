import type {
  PayrollBreakdownRow,
  PayrollDiscrepancyKind,
  PayrollPeriodEditorRow,
  PayrollResponse,
  PayrollUnpaidReason,
} from "@/lib/api"
import { formatMoney, formatVndRate } from "@/lib/currency"
import { toCsv } from "@/lib/csv"

/** What the Salary page calls an editor: their nickname, else their username. */
export function editorName(row: { nickname: string | null; username: string | null }): string {
  return row.nickname || row.username || "Unknown editor"
}

/** Why a row is not paid yet, in the words the table shows. */
export const UNPAID_REASON_LABELS: Readonly<Record<PayrollUnpaidReason, string>> = {
  PERIOD_OPEN: "Lock the period first",
  PAYMENT_REVERTED: "Payment reverted",
  NOTHING_TO_PAY: "Nothing to pay",
  NEGATIVE_BASE: "Negative base",
  CHANGED_AFTER_LOCK: "Changed after lock",
  NOT_A_MEMBER: "No longer a member",
}

/** "Changes after lock": what happened to a snapshotted task. */
export const DISCREPANCY_KIND_LABELS: Readonly<Record<PayrollDiscrepancyKind, string>> = {
  VALUE_CHANGED: "Value changed",
  NOT_COMPLETED: "No longer completed",
  ASSIGNEE_CHANGED: "Editor changed",
  TASK_DELETED: "Task deleted",
  PERIOD_CHANGED: "Moved to another period",
  CHANGE_UNDONE: "Back as in the snapshot",
}

/** Known labels only — an unknown word from a newer server is dropped rather than shown raw. */
export function unpaidReasonLabels(reasons: readonly string[] | null | undefined): string[] {
  return (reasons ?? [])
    .map((reason) => UNPAID_REASON_LABELS[reason as PayrollUnpaidReason])
    .filter((label): label is string => !!label)
}

export function discrepancyKindLabels(kinds: readonly string[] | null | undefined): string[] {
  return (kinds ?? [])
    .map((kind) => DISCREPANCY_KIND_LABELS[kind as PayrollDiscrepancyKind])
    .filter((label): label is string => !!label)
}

/** "Ronda › October launch › Edit" — Brand › Project › Sub-folder, as far as the task goes. */
export function breakdownPath(row: Pick<PayrollBreakdownRow, "brandName" | "projectName" | "projectFolderName">): string {
  const parts = [row.brandName ?? "No brand", row.projectName, row.projectFolderName].filter(
    (part): part is string => !!part
  )
  return parts.join(" › ")
}

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" })
const DAY_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
})

/** "9 Oct 2026" — the API's zone-less date-times read as local time, like the rest of the app. Null when unreadable. */
export function formatDay(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : DAY.format(date)
}

/** "9 Oct 2026, 14:35". */
export function formatDayTime(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : DAY_TIME.format(date)
}

/** "1 USD = 25.822,18 đ" — a rate is VND per unit of the payout currency, with its own decimals (BUG-S5-006). */
export function rateText(currency: string, rate: number | null | undefined): string | null {
  if (!rate || currency === "VND") return null
  return `1 ${currency} = ${formatVndRate(rate)}`
}

/**
 * What a recorded payment paid out, in the currency it was paid in: "$354.30 at 1 USD = 25.400 đ", or the dong total
 * for a VND payment.
 */
export function paidOutText(payment: Pick<PayrollResponse, "payoutCurrency" | "payoutAmount" | "payoutRate" | "totalAmount">): string {
  const currency = payment.payoutCurrency || "VND"
  if (currency === "VND" || payment.payoutAmount == null) return formatMoney(payment.totalAmount, "VND")
  const rate = rateText(currency, payment.payoutRate)
  return `${formatMoney(payment.payoutAmount, currency)}${rate ? ` at ${rate}` : ""}`
}

/** The "Paid in" estimate of an unpaid row: total ÷ today's rate, as the server computed it. Null in dong. */
export function payoutEstimateText(row: Pick<PayrollPeriodEditorRow, "payoutCurrency" | "payoutAmount">): string | null {
  if (!row.payoutCurrency || row.payoutCurrency === "VND") return null
  return `≈ ${formatMoney(row.payoutAmount, row.payoutCurrency)}`
}

function statusWord(row: PayrollPeriodEditorRow): string {
  if (row.paymentStatus === "PAID") return "Paid"
  if (row.paymentStatus === "REVERTED") return "Reverted"
  return "Unpaid"
}

/**
 * The Salary table as CSV, one line per editor. No penalty and no letter grade (both are gone); the bonus tier reads
 * "Rank 1". Dong figures are plain numbers so a spreadsheet can add them up; the payout column is in the editor's
 * currency (what was paid, or today's estimate while unpaid).
 */
export function payrollCsv(rows: readonly PayrollPeriodEditorRow[], periodName: string): string {
  const header = [
    "Period",
    "Editor",
    "Member",
    "Completed tasks",
    "Completed pay (VND)",
    "Adjustments (VND)",
    "Base salary (VND)",
    "Bonus tier",
    "Bonus (VND)",
    "Total (VND)",
    "Status",
    "Paid at",
    "Recorded base (VND)",
    "Base change reason",
    "Paid in",
    "Payout",
    "Rate (VND per unit)",
    "Pending (VND)",
    "Overdue tasks (not in pending)",
    "Overdue pay (VND, not in pending)",
  ]
  const lines = rows.map((r) => {
    const payment = r.payment
    const currency = payment?.payoutCurrency || r.payoutCurrency || "VND"
    const payout = payment ? (payment.payoutAmount ?? payment.totalAmount) : r.payoutAmount
    const rate = payment ? payment.payoutRate : r.payoutRate
    return [
      periodName,
      editorName(r),
      r.member ? "Yes" : "No",
      String(r.taskCount),
      String(r.completedRevenue),
      String(r.adjustmentTotal),
      String(r.base),
      r.bonus ? `Rank ${r.bonus.rank}` : "",
      String(r.bonusAmount),
      String(r.total),
      statusWord(r),
      payment?.paidAt ?? "",
      payment ? String(payment.baseSalary) : "",
      payment?.baseOverrideReason ?? "",
      currency,
      String(payout ?? ""),
      rate != null && currency !== "VND" ? String(rate) : "",
      String(r.pendingRevenue),
      String(r.overdueExcludedCount),
      String(r.overdueExcludedRevenue),
    ]
  })
  // toCsv neutralises formula-looking cells — a nickname or a reason is free text.
  return toCsv([header, ...lines])
}

/** A file name from the period's name: "payroll-october-2026.csv". */
export function payrollCsvFileName(periodName: string): string {
  const slug = periodName
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    // QA S5 (BUG-S5-017): "đ" carries its stroke inside the letter, so NFKD leaves it whole and the next rule dropped
    // it as punctuation — "GPT-QA Kỳ lương B đẹp" became "…-b-ep". It is the letter d, as every other diacritic here is
    // reduced to its base letter.
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `payroll-${slug || "period"}.csv`
}

/** Starts a browser download of the period's CSV. */
export function downloadPayrollCsv(rows: readonly PayrollPeriodEditorRow[], periodName: string) {
  const blob = new Blob([payrollCsv(rows, periodName)], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = payrollCsvFileName(periodName)
  link.click()
  URL.revokeObjectURL(url)
}
