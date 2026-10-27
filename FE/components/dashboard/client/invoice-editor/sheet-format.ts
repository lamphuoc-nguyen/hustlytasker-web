import { formatVnd, isDongCurrency } from "@/lib/currency"

/**
 * What the PDF prints, copied exactly (OpenPdfInvoiceRenderer, API-CONTRACT §7): the fixed labels, the money format
 * (`<currency><amount>` with 2 decimals and no thousands separator; the dong "1.500.000 đ"), the dd/MM/yyyy dates, percent labels without
 * trailing zeros, and the multi-line rule (blank lines dropped, each line trimmed). The paper reads only these, so a
 * change in the renderer is a change here and nowhere else.
 */

export const SHEET_LABELS = {
  title: "INVOICE",
  billTo: "BILL TO",
  date: "DATE",
  dueDate: "DUE DATE",
  onReceipt: "On Receipt",
  po: "PO / REF",
  description: "DESCRIPTION",
  qty: "QTY",
  rate: "RATE",
  disc: "DISC.",
  amount: "AMOUNT",
  subtotal: "Subtotal",
  discount: "Discount",
  tax: "Tax",
  lessDeposit: "Less Deposit",
  totalDue: "Total Due",
  notes: "NOTES",
  terms: "TERMS",
  paymentInformation: "PAYMENT INFORMATION",
  beneficiary: "Beneficiary: ",
  bank: "Bank: ",
  accountNo: "Account No: ",
  swift: "SWIFT/BIC: ",
  bankAddress: "Bank Address: ",
  payOnline: "Pay online: ",
} as const

/** HALF_UP to `scale` decimals for the non-negative figures of an invoice (float noise removed first). */
export function roundHalfUp(value: number, scale: number): number {
  const factor = 10 ** scale
  const shifted = Number((Math.abs(value) * factor).toPrecision(15))
  const rounded = Math.floor(shifted + 0.5) / factor
  return value < 0 ? -rounded : rounded
}

/**
 * QA S5 (BUG-S5-021) — the sign a figure prints with when the invoice has no currency of its own: the dollar sign, USD
 * being what every other surface already reads a blank currency as (`billingCurrency(null)`, `chromeCurrencyCode`,
 * `formatInvoiceTotal`). Mirrors the PDF's `InvoiceFigures.DEFAULT_SIGN`; both had printed the bare number.
 */
export const DEFAULT_SIGN = "$"

/**
 * "$1069.20", "USD45.00", "$45.00" with no currency of its own — the PDF's `amount()` (`InvoiceFigures.formatAmount`:
 * 2 decimals, no grouping). The dong (owner decision 2026-10-20) prints "1.500.000 đ": whole units, dots every three,
 * "đ" after — the app's Salary format (`formatVnd`).
 */
export function formatSheetAmount(currency: string | null | undefined, amount: number): string {
  if (isDongCurrency(currency)) return formatVnd(roundHalfUp(amount, 0))
  const n = roundHalfUp(amount, 2).toFixed(2)
  return `${currency && currency.trim() ? currency : DEFAULT_SIGN}${n}`
}

/** "2026-10-19" (or a LocalDateTime) → "19/10/2026"; "" when it isn't a date. */
export function formatSheetDate(iso: string | null | undefined): string {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null
  return match ? `${match[3]}/${match[2]}/${match[1]}` : ""
}

/** "10%", "7.5%" — the PDF's `percent()`. */
export function percentLabel(value: number): string {
  return `${Number(roundHalfUp(value, 4).toString())}%`
}

/** The PDF's `lines()`: each line trimmed, blank lines dropped. */
export function sheetLines(text: string | null | undefined): string[] {
  if (!text || !text.trim()) return []
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

/** The due label as printed: upper-cased, "DUE DATE" when blank. */
export function sheetDueLabel(label: string | null | undefined): string {
  return label && label.trim() ? label.trim().toUpperCase() : SHEET_LABELS.dueDate
}

/**
 * The code points the PDF's font prints: Noto Sans Regular and Bold 2.015, embedded by the renderer since 2026-10-19
 * (hustlytasker-api `src/main/resources/fonts`, read off both fonts' cmap — a character must be in both, since any text
 * may print in either weight). Latin with every Vietnamese letter, Greek, Cyrillic, punctuation and the currency signs
 * ("₫", "€", "₩", ...); not emoji, CJK, Thai, Arabic, ... Inclusive [first, last] pairs, ascending.
 */
const PDF_FONT_RANGES: readonly (readonly [number, number])[] = [
  [0x20, 0x7E], [0xA0, 0x377], [0x37A, 0x37F], [0x384, 0x38A], [0x38C, 0x38C], [0x38E, 0x3A1], [0x3A3, 0x3E1],
  [0x3F0, 0x52F], [0x10FB, 0x10FB], [0x1AB0, 0x1AC0], [0x1AC5, 0x1AC5], [0x1AC7, 0x1ACE], [0x1C80, 0x1C88],
  [0x1D00, 0x1DF9], [0x1DFB, 0x1F15], [0x1F18, 0x1F1D], [0x1F20, 0x1F45], [0x1F48, 0x1F4D], [0x1F50, 0x1F57],
  [0x1F59, 0x1F59], [0x1F5B, 0x1F5B], [0x1F5D, 0x1F5D], [0x1F5F, 0x1F7D], [0x1F80, 0x1FB4], [0x1FB6, 0x1FC4],
  [0x1FC6, 0x1FD3], [0x1FD6, 0x1FDB], [0x1FDD, 0x1FEF], [0x1FF2, 0x1FF4], [0x1FF6, 0x1FFE], [0x2000, 0x2064],
  [0x2066, 0x2071], [0x2074, 0x208E], [0x2090, 0x209C], [0x20A0, 0x20C0], [0x20F0, 0x20F0], [0x2100, 0x215F],
  [0x2183, 0x2184], [0x2189, 0x2189], [0x2212, 0x2212], [0x25CC, 0x25CC], [0x2C60, 0x2C7F], [0x2DE0, 0x2E5D],
  [0xA640, 0xA69F], [0xA700, 0xA7CA], [0xA7D0, 0xA7D1], [0xA7D3, 0xA7D3], [0xA7D5, 0xA7D9], [0xA7F2, 0xA7FF],
  [0xA92E, 0xA92E], [0xAB30, 0xAB6B], [0xFB00, 0xFB06], [0xFE00, 0xFE00], [0xFE20, 0xFE2F], [0xFEFF, 0xFEFF],
  [0xFFFC, 0xFFFD], [0x10780, 0x10785], [0x10787, 0x107B0], [0x107B2, 0x107BA], [0x1DF00, 0x1DF1E],
]

function pdfFontPrints(code: number): boolean {
  let low = 0
  let high = PDF_FONT_RANGES.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const [first, last] = PDF_FONT_RANGES[mid]
    if (code < first) high = mid - 1
    else if (code > last) low = mid + 1
    else return true
  }
  return false
}

/**
 * The first character of `text` the PDF font can't print (emoji, CJK, Thai…), or null. Vietnamese letters and "₫" print
 * since the PDF embeds Noto Sans (finding 17, owner decision 2026-10-19); what the font lacks the PDF still drops silently,
 * so the editor warns about exactly that (W-01). Control characters are not checked: the server drops them (tab and line
 * breaks are kept as layout).
 */
export function firstUnprintableChar(text: string | null | undefined): string | null {
  if (!text) return null
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f) continue
    if (pdfFontPrints(code)) continue
    return char
  }
  return null
}
