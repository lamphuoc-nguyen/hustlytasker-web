/**
 * Formatting helpers shared by the portal's four sections.
 *
 * Timestamps arrive as Java `LocalDateTime` (`2026-08-27T10:15:30`) — no zone,
 * which `new Date()` reads as local time (`…At` moments get their `Z` back in
 * lib/api/client.ts). Deadlines are moments read through lib/deadline.ts
 * (`formatPortalDeadline`), so one reads the same here as on the task board.
 */

import { currencyCodeOf, formatInvoiceMoney, formatVnd, isDongCurrency } from "@/lib/currency"
import { formatDeadlineWith, type DeadlineSource } from "@/lib/deadline"

const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
})

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
})

export function formatPortalDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : DATE_FORMATTER.format(date)
}

/**
 * "29 Oct 2026" — a deadline (task or desired) in the portal's date style: an all-day one as its own date, a timed one on
 * its day in the viewer's zone (lib/deadline.ts). Null without one.
 */
export function formatPortalDeadline(source: DeadlineSource): string | null {
  return formatDeadlineWith(source, "en-GB", { day: "numeric", month: "short", year: "numeric" })
}

export function formatPortalDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : DATE_TIME_FORMATTER.format(date)
}

/**
 * Invoice amounts carry their own currency (the real invoices say "$45.00"
 * next to a "Change your CURRENCY ----> USD" line), so this never assumes one.
 * The dong and the other billing currencies use the app's shared invoice format
 * (`formatInvoiceMoney`: "1.500.000 đ", "A$1,250.00", "€980.00"). Dollars and
 * unknown codes go through Intl; an unknown code degrades to a plain number
 * rather than silently labelling the amount as something else.
 *
 * QA S5 (BUG-S5-021): a *missing* currency is the one case that no longer
 * degrades. An invoice issued from a billing profile with an empty Currency
 * froze none, so the portal, the PDF and the editor's paper all printed bare
 * numbers ("400.13") beside an action bar reading "$400.13" — while the rest of
 * the app already reads a blank currency as USD (`billingCurrency(null)`,
 * `formatInvoiceTotal`, `chromeCurrencyCode`). One rule now: blank = USD.
 */
export function formatPortalMoney(amount: number, currency: string | null | undefined): string {
  // Owner decision 2026-10-20: the dong as the invoice's PDF prints it, "1.500.000 đ" (whatever symbol was stored).
  if (isDongCurrency(currency)) return formatVnd(amount)
  if (!currency) return formatInvoiceMoney(amount, "USD")
  // Owner decision 2026-10-20: an invoice in another billing currency shows its own symbol and cents ("A$1,250.00",
  // "€980.00") — the stored symbol used to fall through to "980.00 €". Dollar invoices read exactly as before.
  const code = currencyCodeOf(currency)
  if (code && code !== "USD") return formatInvoiceMoney(amount, currency)
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}

/**
 * The deposit an invoice used, read from its own two figures: since the deposit
 * fix the saved total due is the subtotal minus the deposit actually taken (there
 * is never tax), so the gap is the deposit. Rounded to cents; 0 when there was
 * none, including invoices issued before the fix (their total equals the subtotal).
 */
export function invoiceDepositApplied(invoice: { subtotal: number; totalDue: number }): number {
  const deposit = Math.round((invoice.subtotal - invoice.totalDue) * 100) / 100
  return deposit > 0 ? deposit : 0
}

/**
 * An invoice the client still has to pay: not paid, not void, and with
 * something to pay. An invoice the deposit fully covered ($0 due) owes nothing.
 */
export function isOutstandingInvoice(invoice: { status: string; totalDue: number }): boolean {
  return invoice.status !== "PAID" && invoice.status !== "VOID" && invoice.totalDue > 0
}

/** 1536 → "1.5 KB". Sizes can be absent on older versions. */
export function formatFileSize(bytes: number | null | undefined): string | null {
  if (bytes == null || bytes < 0) return null
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}
