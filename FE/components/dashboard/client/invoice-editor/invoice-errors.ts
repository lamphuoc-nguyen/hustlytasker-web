import {
  ApiError,
  FINANCE_TASK_NOT_BILLABLE,
  FINANCE_TASK_PERIOD_MISMATCH,
  PAYROLL_PERIOD_ALL,
} from "@/lib/api"
import type {
  BillingProfileResponse,
  InvoicePreviewItem,
  InvoicePreviewResponse,
  PayrollPeriodFilter,
} from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { formatUsd } from "@/lib/format-money"

/**
 * The finance helpers the invoice editor shares with the client sheet and its tests (re-exported by
 * create-invoice-dialog.tsx, their historical home): error wording, the period default, the deposit cap note.
 */

/**
 * The selection no longer matches the server's unbilled tasks: the list is read again (QA VQ-06). Round C: 1608 = a
 * selected task moved to another payroll period than the one this invoice bills.
 */
export const STALE_LIST_CODES: ReadonlySet<number> = new Set([
  1204,
  1205,
  FINANCE_TASK_NOT_BILLABLE,
  FINANCE_TASK_PERIOD_MISMATCH,
])

// Backend messages are Vietnamese. These are the codes the invoice and bank-details routes answer with that the shared
// map (lib/api-error-messages.ts) doesn't word for this dialog.
const INVOICE_ERROR_MESSAGES: Record<number, string> = {
  1204: "Some of these tasks were already invoiced, so they were taken off the list. Check the total and try again.",
  1205: "Some of these tasks were just invoiced elsewhere, so they were taken off the list. Check the total and try again.",
  1207: "This client isn't active in this folder anymore.",
  1209: "Those bank details were deleted. Pick other bank details.",
  1212: "Some of these tasks don't belong to this client or its sub-clients.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Plans & Billing to make changes.",
  1275: "You've reached your plan's invoice limit for this month.",
  [FINANCE_TASK_NOT_BILLABLE]:
    "A task was cancelled or archived since this list loaded, so it was taken off. Check the total and try again.",
  [FINANCE_TASK_PERIOD_MISMATCH]:
    "Some of these tasks moved to another payroll period, so they were taken off the list. Check the total and try again.",
  // Invoice editor (V99).
  1628: "Something on the invoice isn't valid. Check the lines, the due date and the discount.",
  1629: "That invoice number is already used. Type another one, or clear it to get an automatic number.",
  1630: "One of the lines isn't valid. Check its description, quantity and rate.",
  1631: "The due date can't be before the issue date.",
  1632: "The discount can't be more than the subtotal.",
  1633: "One of the fields isn't valid. Check the highlighted fields.",
  1634: "This invoice was already sent with other details. Check it and press Create again.",
}

/** English only: the codes above, then the shared map, then `fallback` — never the backend's `err.message`. */
export function invoiceErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.status === 429) return "Too many changes in a short time. Try again in a minute."
  const code = apiErrorCode(err)
  return (code !== undefined && INVOICE_ERROR_MESSAGES[code]) || apiErrorMessage(err, fallback)
}

/**
 * Payroll period round C — the period an invoice's unbilled list is read for: what was picked, else the workspace's
 * newest OPEN period (`defaultPeriodId`, plan §2.5), else every period (no period open, or none at all). Null while the
 * period list is still being read (the unbilled list waits for it).
 */
export function invoicePeriodFilter(
  picked: PayrollPeriodFilter | null,
  periods: { loaded: boolean; error: string | null; defaultPeriodId: string | null },
): PayrollPeriodFilter | null {
  if (picked) return picked
  if (periods.loaded) return periods.defaultPeriodId ?? PAYROLL_PERIOD_ALL
  return periods.error ? PAYROLL_PERIOD_ALL : null
}

/**
 * What an invoice's PDF needs beyond the invoice itself, for API builds whose invoice doesn't return its lines (since
 * V99 it does, and this is null): kept for invoices created in this session, from the preview they were created with.
 */
export interface InvoicePdfSource {
  items: InvoicePreviewItem[]
  subtotal: number
  billing: BillingProfileResponse
}

export function formatInvoiceStatus(status: string): string {
  return status.charAt(0) + status.slice(1).toLowerCase()
}

/**
 * Why less deposit is used than was entered, or null when all of it is (QA VQ-01): the server never takes more than
 * the client's balance or what the invoice is worth (subtotal − discount + tax). Reads the preview's own figures —
 * nothing is worked out here.
 */
export function depositCapNote(preview: InvoicePreviewResponse): string | null {
  const { requestedDepositDeduction: requested, expectedDepositDeduction: used } = preview
  const payable = preview.amountBeforeDeposit ?? preview.subtotalAmount
  if (!(requested > used)) return null
  if (payable <= 0) return "There's nothing to pay on this invoice, so no deposit is used."
  if (used >= payable) return `The deposit covers the whole invoice, so only ${formatUsd(used)} of it is used.`
  return `Only ${formatUsd(used)} is left in the deposit balance, so that's what will be used.`
}
