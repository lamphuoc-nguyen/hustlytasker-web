import { currencyCodeOf, formatInvoiceMoney, formatVnd, isDongCurrency } from "@/lib/currency"

/** The dong format lives with the other currencies in `lib/currency` — one formatter for the whole app. */
export { formatVnd, isDongCurrency }

export const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
})

/**
 * An invoice's figure in the admin's lists (Billing history, the payments panel): in the invoice's own currency — the dong
 * as the invoice's PDF prints it, "1.500.000 đ"; "A$1,250.00", "€980.00", "£75.50"… with their cents (owner decision
 * 2026-10-20). A dollar invoice (or one with no currency) reads as before, "$1,250".
 */
export function formatInvoiceTotal(amount: number, currency: string | null | undefined): string {
  if (isDongCurrency(currency)) return formatVnd(amount)
  if (!currency?.trim() || currencyCodeOf(currency) === "USD") return formatUsd(amount)
  return formatInvoiceMoney(amount, currency)
}

export function formatUsd(amount: number): string {
  return USD_FORMATTER.format(amount)
}
