import type { PortalTaskStatus } from "@/lib/api"

/**
 * The client-facing status vocabulary. Deliberately short and plain — the
 * backend derives these five from the team's internal pipeline precisely so a
 * client never reads the internal wording, and the labels here shouldn't
 * reintroduce it.
 */
export const PORTAL_STATUS_LABELS: Record<PortalTaskStatus, string> = {
  IN_PROGRESS: "In progress",
  AWAITING_REVIEW: "Waiting on you",
  APPROVED: "Approved",
  CHANGES_REQUESTED: "Changes requested",
  CLOSED: "Closed",
}

export const PORTAL_STATUS_STYLES: Record<PortalTaskStatus, string> = {
  IN_PROGRESS: "bg-violet-500/10 text-violet-700 dark:text-violet-400",
  AWAITING_REVIEW: "bg-amber-500/10 text-amber-800 dark:text-amber-400",
  APPROVED: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-400",
  CHANGES_REQUESTED: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  CLOSED: "bg-muted text-muted-foreground",
}

/**
 * The badge on a deliverable card — phrased as what it means for the client ("Your approval" is the one that asks
 * something of them), not the pipeline state.
 */
export const PORTAL_DELIVERABLE_BADGES: Record<PortalTaskStatus, string> = {
  IN_PROGRESS: "In progress",
  AWAITING_REVIEW: "Your approval",
  APPROVED: "Approved",
  CHANGES_REQUESTED: "Changes requested",
  CLOSED: "Closed",
}

const INVOICE_STATUS_STYLES: Record<string, string> = {
  PAID: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-400",
  PARTIALLY_PAID: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  SENT: "bg-amber-500/10 text-amber-800 dark:text-amber-400",
  OVERDUE: "bg-destructive/10 text-destructive",
  VOID: "bg-muted text-muted-foreground line-through",
  DRAFT: "bg-muted text-muted-foreground",
}

/** Falls back to neutral styling for any status this list hasn't seen. */
export function invoiceStatusStyle(status: string): string {
  return INVOICE_STATUS_STYLES[status] ?? "bg-muted text-muted-foreground"
}

/** "PARTIALLY_PAID" → "Partially paid". */
export function humanizeInvoiceStatus(status: string): string {
  const words = status.toLowerCase().replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}
