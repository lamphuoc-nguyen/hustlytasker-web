/**
 * What the PDF prints, copied exactly (OpenPdfInvoiceRenderer, API-CONTRACT §7): the fixed labels, the money format
 * (`<currency><amount>` with 2 decimals and no thousands separator), the dd/MM/yyyy dates, percent labels without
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

/** "$1069.20", "USD45.00", "45.00" without a currency — the PDF's `amount()` (always 2 decimals, no grouping). */
export function formatSheetAmount(currency: string | null | undefined, amount: number): string {
  const n = roundHalfUp(amount, 2).toFixed(2)
  return currency && currency.trim() ? `${currency}${n}` : n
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

// The characters of Windows-1252 above Latin-1 — Helvetica (WinAnsi) prints these, and nothing else past U+00FF.
const WIN_ANSI_EXTRA = new Set(
  "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ".split("")
)

/**
 * The first character of `text` the PDF font can't print (Vietnamese diacritics, "₫", emoji…), or null. The PDF drops
 * them silently (API-CONTRACT §2), so the editor warns instead (W-01).
 */
export function firstUnprintableChar(text: string | null | undefined): string | null {
  if (!text) return null
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code === 10 || code === 9) continue
    if (code <= 0xff) continue
    if (WIN_ANSI_EXTRA.has(char)) continue
    return char
  }
  return null
}
