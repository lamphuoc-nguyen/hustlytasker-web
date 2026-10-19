export const VND_FORMATTER = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

export const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
})

export function formatVnd(amount: number): string {
  return `${VND_FORMATTER.format(Math.round(amount))} đ`
}

/** The ways a dong is written in a billing profile or on an invoice: the code and the symbols (đ, ₫, VNĐ), any case. */
const DONG_MARKS = new Set(["VND", "₫", "Đ", "VNĐ"])

/** True for the dong, however it was written ("VND", "₫", "đ", "VNĐ"); false for blank or any other currency. */
export function isDongCurrency(currency: string | null | undefined): boolean {
  return !!currency && DONG_MARKS.has(currency.trim().toUpperCase())
}

/**
 * An invoice's figure in the admin's lists (Billing history, the payments panel): the dong as the invoice's PDF prints it,
 * "1.500.000 đ" (owner decision 2026-10-20); every other invoice as before.
 */
export function formatInvoiceTotal(amount: number, currency: string | null | undefined): string {
  return isDongCurrency(currency) ? formatVnd(amount) : formatUsd(amount)
}

export function formatUsd(amount: number): string {
  return USD_FORMATTER.format(amount)
}
