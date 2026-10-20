import { ApiError } from "@/lib/api"
import type { BillingProfileResponse, InvoicePreviewIssue } from "@/lib/api"

import { COPY } from "./invoice-copy"
import { daysBetween, dueDateOf, effectiveSendTo, headingAt, parseIsoDate, type InvoiceDoc } from "./invoice-model"
import { firstUnprintableChar } from "./sheet-format"

/**
 * The editor's inline checks (UX-SPEC §18.2): the server's rules (API-CONTRACT §2) mirrored, so a sheet the editor lets
 * through is one create accepts. Issues are keyed by the field's id on the paper (`data-field`) and come back in
 * document order, so "Fix the highlighted fields" can focus the first one.
 */

export const LIMITS = {
  short: 120,
  long: 2000,
  description: 500,
  number: 40,
  link: 500,
  email: 254,
  lines: 200,
  quantity: 100_000,
  money: 1_000_000_000_000,
} as const

export type IssueSeverity = "error" | "warning"

export interface FieldIssue {
  /** The field's `data-field` id: "issuer.email", "lines.<key>.unitPrice", "deposit"… */
  field: string
  message: string
  severity: IssueSeverity
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const INVOICE_NUMBER = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/
const LINK = /^https?:\/\/[^\s/?#]+[^\s]*$/i

/** The fields of the sheet, top to bottom, then the panel's. Line fields slot in at "lines". */
const SHEET_ORDER = [
  "issuer.name",
  "issuer.address",
  "issuer.email",
  "title",
  "billTo.name",
  "billTo.address",
  "billTo.email",
  "invoiceNumber",
  "issueDate",
  "dueDateLabel",
  "dueDate",
  "poReference",
  "lines",
  "discount",
  "tax",
  "notes",
  "terms",
  "paymentLink",
  "billingProfileId",
  "taskIds",
  "currency",
  "deposit",
  "sendTo",
] as const

// A line's heading prints above it, so it comes first.
const LINE_FIELD_ORDER = ["groupLabel", "description", "quantity", "unitPrice", "discountPercent"]

export type LineCell = "groupLabel" | "description" | "quantity" | "unitPrice" | "discountPercent"

export function lineField(key: string, cell: LineCell): string {
  return `lines.${key}.${cell}`
}

/** Sorts issues into document order (lines in their order on the sheet). */
export function sortIssues(issues: FieldIssue[], lineKeys: string[]): FieldIssue[] {
  const rank = (field: string): number[] => {
    if (field.startsWith("lines.")) {
      const rest = field.slice("lines.".length)
      const cell = rest.slice(rest.lastIndexOf(".") + 1)
      const key = rest.slice(0, rest.lastIndexOf("."))
      return [SHEET_ORDER.indexOf("lines"), Math.max(0, lineKeys.indexOf(key)), LINE_FIELD_ORDER.indexOf(cell)]
    }
    const index = SHEET_ORDER.indexOf(field as (typeof SHEET_ORDER)[number])
    return [index < 0 ? SHEET_ORDER.length : index, 0, 0]
  }
  return [...issues].sort((a, b) => {
    const ra = rank(a.field)
    const rb = rank(b.field)
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i]
    return 0
  })
}

export interface ValidationContext {
  /** yyyy-MM-dd of today (injected: validation stays pure). */
  today: string
  /** The client's deposit balance. */
  depositBalance: number
  /** The forecast subtotal (the discount amount can't be more). */
  subtotal: string
  subtotalValue: number
  /** The currency the rate cells are typed in ("VND" = whole numbers only). */
  currencyCode: string
  /** An example amount for V-05. */
  amountExample: string
}

function textIssues(out: FieldIssue[], field: string, value: string, limit: number) {
  if (value.length > limit) out.push({ field, message: COPY.V03(limit), severity: "error" })
  const char = firstUnprintableChar(value)
  if (char) out.push({ field, message: COPY.W01(char), severity: "warning" })
}

export function validateSheet(doc: InvoiceDoc, ctx: ValidationContext): FieldIssue[] {
  const out: FieldIssue[] = []

  textIssues(out, "issuer.name", doc.issuer.name, LIMITS.short)
  textIssues(out, "issuer.address", doc.issuer.address, LIMITS.long)
  textIssues(out, "issuer.email", doc.issuer.email, LIMITS.email)
  if (doc.issuer.email.trim() && !EMAIL.test(doc.issuer.email.trim()))
    out.push({ field: "issuer.email", message: COPY.V11, severity: "error" })
  textIssues(out, "title", doc.title, LIMITS.short)
  textIssues(out, "billTo.name", doc.billTo.name, LIMITS.short)
  textIssues(out, "billTo.address", doc.billTo.address, LIMITS.long)
  textIssues(out, "billTo.email", doc.billTo.email, LIMITS.email)
  if (doc.billTo.email.trim() && !EMAIL.test(doc.billTo.email.trim()))
    out.push({ field: "billTo.email", message: COPY.V11, severity: "error" })

  const number = doc.invoiceNumber.trim()
  if (number && !INVOICE_NUMBER.test(number)) out.push({ field: "invoiceNumber", message: COPY.numberFormat, severity: "error" })

  const issueOffset = daysBetween(ctx.today, doc.issueDate)
  if (!parseIsoDate(doc.issueDate) || !(Math.abs(issueOffset) <= 366))
    out.push({ field: "issueDate", message: COPY.issueDateRange, severity: "error" })
  textIssues(out, "dueDateLabel", doc.dueDateLabel, LIMITS.short)
  const due = dueDateOf(doc)
  if (doc.duePreset === "custom" && !due) {
    // "Custom date" with no date picked prints On Receipt — nothing to flag.
  } else if (due && daysBetween(doc.issueDate, due) < 0) {
    out.push({ field: "dueDate", message: COPY.V15, severity: "error" })
  }
  textIssues(out, "poReference", doc.poReference, LIMITS.short)

  doc.lines.forEach((line, index) => {
    // A heading is checked where it prints: at the first line of its run.
    const heading = headingAt(doc.lines, index)
    if (heading !== null) textIssues(out, lineField(line.key, "groupLabel"), line.groupLabel, LIMITS.short)
    const description = line.description.trim()
    if (!description) out.push({ field: lineField(line.key, "description"), message: COPY.V02, severity: "error" })
    else textIssues(out, lineField(line.key, "description"), line.description, LIMITS.description)
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > LIMITS.quantity)
      out.push({ field: lineField(line.key, "quantity"), message: COPY.V04, severity: "error" })
    if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0)
      out.push({ field: lineField(line.key, "unitPrice"), message: COPY.V06, severity: "error" })
    else if (line.unitPrice > LIMITS.money)
      out.push({ field: lineField(line.key, "unitPrice"), message: COPY.amountTooLarge, severity: "error" })
    else if (ctx.currencyCode === "VND" && !Number.isInteger(line.unitPrice))
      out.push({ field: lineField(line.key, "unitPrice"), message: COPY.V05(ctx.amountExample), severity: "error" })
    else if (line.kind === "task" && line.source && line.source.price == null && line.unitPrice === 0)
      out.push({ field: lineField(line.key, "unitPrice"), message: COPY.V12, severity: "warning" })
    if (line.discountPercent !== null && !(line.discountPercent >= 0 && line.discountPercent <= 100))
      out.push({ field: lineField(line.key, "discountPercent"), message: COPY.V07, severity: "error" })
  })

  if (doc.discountValue !== null) {
    if (doc.discountMode === "percent") {
      if (!(doc.discountValue >= 0 && doc.discountValue <= 100))
        out.push({ field: "discount", message: COPY.V07, severity: "error" })
    } else if (doc.discountValue < 0) {
      out.push({ field: "discount", message: COPY.V06, severity: "error" })
    } else if (doc.discountValue > ctx.subtotalValue) {
      out.push({ field: "discount", message: COPY.V09(ctx.subtotal), severity: "error" })
    }
  }
  if (doc.taxPercent !== null && !(doc.taxPercent >= 0 && doc.taxPercent <= 100))
    out.push({ field: "tax", message: COPY.V10, severity: "error" })

  textIssues(out, "notes", doc.notes, LIMITS.long)
  textIssues(out, "terms", doc.terms, LIMITS.long)
  const link = doc.paymentLink.trim()
  if (link.length > LIMITS.link) out.push({ field: "paymentLink", message: COPY.V03(LIMITS.link), severity: "error" })
  else if (link && !LINK.test(link)) out.push({ field: "paymentLink", message: COPY.V16, severity: "error" })

  if (doc.useDeposit) {
    if (doc.depositAmount < 0) out.push({ field: "deposit", message: COPY.V06, severity: "error" })
    else if (doc.depositAmount > ctx.depositBalance) out.push({ field: "deposit", message: COPY.V13, severity: "error" })
  }
  const sendTo = effectiveSendTo(doc).trim()
  if (doc.sendEmail && sendTo && !EMAIL.test(sendTo)) out.push({ field: "sendTo", message: COPY.V11, severity: "error" })

  return sortIssues(
    out,
    doc.lines.map((l) => l.key),
  )
}

// ─── Server answers → field issues ───

/** The English text for a field the server refused (the backend's own text is Vietnamese and never shown). */
function serverMessage(field: string, code: number | undefined, ctx: { subtotal: string; amountExample: string }): string {
  if (code === 1629) return COPY.V14
  if (code === 1631) return COPY.V15
  if (code === 1632) return COPY.V09(ctx.subtotal)
  if (code === 1209) return "Those bank details were deleted. Pick other bank details."
  if (code === 1212) return "Some of these tasks don't belong to this client or its sub-clients."
  if (field === "invoiceNumber") return COPY.numberFormat
  if (field === "paymentLink") return COPY.V16
  if (field === "currency") return COPY.currencyFormat
  if (field.endsWith("email")) return COPY.V11
  if (field === "issueDate") return COPY.issueDateRange
  if (field.endsWith(".description") || /^items\[\d+]$/.test(field)) return COPY.V02
  if (field.endsWith(".quantity")) return COPY.V04
  if (field.endsWith(".unitPrice")) return COPY.V05(ctx.amountExample)
  if (field.endsWith("discountPercent")) return COPY.V07
  if (field.endsWith(".taskId")) return COPY.lineTaskGone
  if (field.endsWith(".groupLabel")) return COPY.V03(LIMITS.short)
  if (field === "taxPercent") return COPY.V10
  if (field === "discountAmount") return COPY.V06
  return COPY.E05
}

/**
 * W-01 on what the PDF prints without the admin typing it: the agency's name when the From name is blank, the client's
 * name when the Bill to name is blank, the billing profile's bank details and the currency. The PDF font (Noto Sans,
 * embedded) prints Vietnamese and "₫" but drops what it lacks (emoji, CJK…), so these warn exactly like typed text does.
 * Warnings only: nothing is blocked.
 */
export function printedDefaultIssues(
  doc: Pick<InvoiceDoc, "issuer" | "billTo">,
  ctx: {
    issuerName: string | null
    billToName: string
    profile: Pick<BillingProfileResponse, "beneficiaryName" | "bankName" | "accountNumber" | "swiftCode" | "address"> | null
    /** The currency printed before every figure. */
    currency?: string | null
  },
): FieldIssue[] {
  const out: FieldIssue[] = []
  const check = (field: string, value: string | null | undefined) => {
    const char = firstUnprintableChar(value)
    if (char) out.push({ field, message: COPY.W01b(char), severity: "warning" })
  }
  if (!doc.issuer.name.trim()) check("issuer.name", ctx.issuerName)
  if (!doc.billTo.name.trim()) check("billTo.name", ctx.billToName)
  if (ctx.profile) {
    const { beneficiaryName, bankName, accountNumber, swiftCode, address } = ctx.profile
    check("billingProfileId", [beneficiaryName, bankName, accountNumber, swiftCode, address].filter(Boolean).join("\n"))
  }
  check("currency", ctx.currency)
  return out
}

/** A request path ("items[2].unitPrice", "billTo.email", "discountAmount") → the editor's field id. */
export function editorFieldOf(path: string, lineKeys: string[]): string {
  const item = /^items\[(\d+)](?:\.(\w+))?$/.exec(path)
  if (item) {
    const key = lineKeys[Number(item[1])] ?? lineKeys[0] ?? ""
    const cell: LineCell =
      item[2] === "quantity" || item[2] === "unitPrice" || item[2] === "discountPercent" || item[2] === "groupLabel"
        ? item[2]
        : "description"
    return lineField(key, cell)
  }
  if (path === "discountAmount" || path === "discountPercent") return "discount"
  if (path === "taxPercent") return "tax"
  if (path === "requestedDepositDeduction") return "deposit"
  if (path === "clientEmail") return "sendTo"
  return path
}

/** The preview's `issues` (what create would refuse) as field issues. */
export function previewIssues(
  issues: InvoicePreviewIssue[] | undefined,
  lineKeys: string[],
  ctx: { subtotal: string; amountExample: string },
): FieldIssue[] {
  return (issues ?? []).map((issue) => ({
    field: editorFieldOf(issue.field, lineKeys),
    message: serverMessage(issue.field, issue.code, ctx),
    severity: "error" as const,
  }))
}

/** A refused request's `data` (`{path: message}`, one entry per field) as field issues; [] when it names no field. */
export function errorFieldIssues(
  err: unknown,
  lineKeys: string[],
  ctx: { subtotal: string; amountExample: string },
): FieldIssue[] {
  if (!(err instanceof ApiError) || !err.data || typeof err.data !== "object" || Array.isArray(err.data)) return []
  return Object.keys(err.data as Record<string, unknown>).map((path) => ({
    field: editorFieldOf(path, lineKeys),
    message: serverMessage(path, err.code, ctx),
    severity: "error" as const,
  }))
}
