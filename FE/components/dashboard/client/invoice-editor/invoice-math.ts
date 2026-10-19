import type { BillingProfileResponse, InvoicePreviewResponse } from "@/lib/api"
import { BILLING_CURRENCIES, type BillingCurrencyCode } from "@/lib/currency"

import { lineAmount, type InvoiceDoc } from "./invoice-model"
import { roundHalfUp } from "./sheet-format"

/**
 * The editor's live forecast of the server's figures (API-CONTRACT §4, `InvoiceSheet`): HALF_UP to the currency's scale
 * (0 for the dong, else 2). The server's preview is the source of truth; this only keeps the paper moving while the
 * preview is on its way, and flags a difference when it lands.
 */

const DONG_MARKS = new Set(["VND", "₫", "Đ", "VNĐ"])

/** 0 for the dong (VND, ₫, đ, VNĐ), 2 for everything else — the server's `currencyScale`. */
export function currencyScaleOf(printed: string | null | undefined): number {
  return printed && DONG_MARKS.has(printed.trim().toUpperCase()) ? 0 : 2
}

/** The billing currency a printed currency names ("$" → USD, "€" → EUR, "VNĐ" → VND), or null when it names none. */
export function currencyCodeOf(printed: string | null | undefined): BillingCurrencyCode | null {
  const value = printed?.trim()
  if (!value) return null
  if (DONG_MARKS.has(value.toUpperCase())) return "VND"
  if (value.toUpperCase() === "US$") return "USD"
  const byCode = BILLING_CURRENCIES.find((c) => c.code === value.toUpperCase())
  if (byCode) return byCode.code
  return BILLING_CURRENCIES.find((c) => c.symbol === value)?.code ?? null
}

/**
 * What the sheet prints for a picked billing currency: its symbol, except the dong — "VND", as the server freezes it
 * (finding 19, decided while the PDF font could not print "₫"; the embedded Noto Sans now can, the rule is kept).
 */
export function printedCurrencyFor(code: string): string {
  const info = BILLING_CURRENCIES.find((c) => c.code === code)
  if (!info) return code
  return info.code === "VND" ? "VND" : info.symbol
}

/** The billing currency the Currency select starts on: the profile's, else USD. */
export function profileCurrencyCode(profile: BillingProfileResponse | null | undefined): BillingCurrencyCode {
  return currencyCodeOf(profile?.currency) ?? "USD"
}

/**
 * The currency printed before every figure: the picked one when it differs from the profile's, else the profile's own —
 * except a dong written as a symbol ("₫", "đ", "VNĐ"): "VND", as the server freezes it (finding 19).
 */
export function sheetCurrency(doc: Pick<InvoiceDoc, "currency">, profile: BillingProfileResponse | null | undefined): string {
  if (doc.currency && doc.currency !== profileCurrencyCode(profile)) return printedCurrencyFor(doc.currency)
  if (profile) return currencyScaleOf(profile.currency) === 0 ? printedCurrencyFor("VND") : (profile.currency ?? "").trim()
  return doc.currency ? printedCurrencyFor(doc.currency) : ""
}

/** The billing currency the chrome formats money in (the action bar's Total due). */
export function chromeCurrencyCode(doc: Pick<InvoiceDoc, "currency">, profile: BillingProfileResponse | null | undefined) {
  return (doc.currency || profileCurrencyCode(profile)) as BillingCurrencyCode
}

export interface SheetFigures {
  /** One per line, in order. */
  lineAmounts: number[]
  subtotal: number
  /** null when the discount is an amount, or none. */
  discountPercent: number | null
  discountAmount: number
  /** 0 = no tax row. */
  taxPercent: number
  taxAmount: number
  /** subtotal − discount + tax: what the deposit is capped at. */
  payable: number
  requestedDeposit: number
  deposit: number
  totalDue: number
}

export function computeFigures(
  doc: Pick<
    InvoiceDoc,
    "lines" | "discountMode" | "discountValue" | "taxPercent" | "useDeposit" | "depositAmount"
  >,
  options: { scale: number; depositBalance: number },
): SheetFigures {
  const { scale } = options
  const lineAmounts = doc.lines.map((line) => lineAmount(line, scale))
  const subtotal = roundHalfUp(
    lineAmounts.reduce((sum, amount) => sum + amount, 0),
    scale,
  )
  const discountValue = doc.discountValue && doc.discountValue > 0 ? doc.discountValue : 0
  const discountPercent = doc.discountMode === "percent" && discountValue > 0 ? discountValue : null
  const discountAmount =
    discountPercent !== null ? roundHalfUp((subtotal * discountPercent) / 100, scale) : roundHalfUp(discountValue, scale)
  const taxPercent = doc.taxPercent && doc.taxPercent > 0 ? doc.taxPercent : 0
  const taxAmount = roundHalfUp(((subtotal - discountAmount) * taxPercent) / 100, scale)
  const payable = Math.max(0, roundHalfUp(subtotal - discountAmount + taxAmount, scale))
  const requestedDeposit = doc.useDeposit ? Math.max(0, doc.depositAmount) : 0
  const deposit = Math.max(0, Math.min(requestedDeposit, Math.max(0, options.depositBalance), payable))
  const totalDue = Math.max(0, roundHalfUp(payable - deposit, scale))
  return {
    lineAmounts,
    subtotal,
    discountPercent,
    discountAmount,
    taxPercent,
    taxAmount,
    payable,
    requestedDeposit,
    deposit,
    totalDue,
  }
}

/** The preview's figures in the same shape, for the paper to show once it is fresh. */
export function serverFigures(preview: InvoicePreviewResponse, local: SheetFigures): SheetFigures {
  const discountAmount = preview.discountAmount ?? 0
  const taxAmount = preview.taxAmount ?? 0
  return {
    lineAmounts: local.lineAmounts.map((amount, i) => preview.items[i]?.amount ?? amount),
    subtotal: preview.subtotalAmount,
    discountPercent: preview.discountPercent ?? null,
    discountAmount,
    taxPercent: preview.taxPercent ?? 0,
    taxAmount,
    payable: preview.amountBeforeDeposit ?? preview.subtotalAmount - discountAmount + taxAmount,
    requestedDeposit: preview.requestedDepositDeduction,
    deposit: preview.expectedDepositDeduction,
    totalDue: preview.totalDue,
  }
}

export type FigureRow = "line" | "subtotal" | "discount" | "tax" | "deposit" | "totalDue"

export interface FigureMismatch {
  row: FigureRow
  /** For a line: its index. */
  index?: number
  server: number
  local: number
}

/** Every row where the server and the forecast differ by at least one minor unit, in sheet order. */
export function figureMismatches(server: SheetFigures, local: SheetFigures, scale: number): FigureMismatch[] {
  const unit = 10 ** -scale
  const differs = (a: number, b: number) => Math.abs(a - b) >= unit - 1e-9
  const out: FigureMismatch[] = []
  local.lineAmounts.forEach((amount, index) => {
    const s = server.lineAmounts[index]
    if (s !== undefined && differs(s, amount)) out.push({ row: "line", index, server: s, local: amount })
  })
  if (differs(server.subtotal, local.subtotal)) out.push({ row: "subtotal", server: server.subtotal, local: local.subtotal })
  if (differs(server.discountAmount, local.discountAmount))
    out.push({ row: "discount", server: server.discountAmount, local: local.discountAmount })
  if (differs(server.taxAmount, local.taxAmount)) out.push({ row: "tax", server: server.taxAmount, local: local.taxAmount })
  if (differs(server.deposit, local.deposit)) out.push({ row: "deposit", server: server.deposit, local: local.deposit })
  if (differs(server.totalDue, local.totalDue)) out.push({ row: "totalDue", server: server.totalDue, local: local.totalDue })
  return out
}
