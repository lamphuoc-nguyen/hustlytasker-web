import { v4 as uuidv4 } from "uuid"

import { PAYROLL_PERIOD_ALL, PAYROLL_PERIOD_NONE } from "@/lib/api"
import type {
  BillingProfileResponse,
  CreateInvoiceRequest,
  InvoiceLineItemRequest,
  InvoiceParty,
  PayrollPeriodFilter,
} from "@/lib/api"

import { profileCurrencyCode, printedCurrencyFor } from "./invoice-math"
import { billedTaskIds, dueDateOf, effectiveSendTo, type InvoiceDoc, type PartyDraft } from "./invoice-model"

/**
 * Editor state → the one body preview, preview PDF and create share (UX-SPEC §20, API-CONTRACT §2). The preview and
 * create send exactly the same JSON, so the server's figures are the figures of what gets created.
 */

// C0 and C1 control characters except tab (kept by the server) and line feed.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g

/** One-line text as the server stores it: control characters (line breaks too) dropped, both ends trimmed. */
export function cleanSingleLine(text: string): string {
  return text.replace(/\r\n?|\n/g, " ").replace(CONTROL, "").replace(/\t/g, " ").trim()
}

/**
 * Multi-line text as the server stores it: CRLF/CR → LF, control characters dropped (LF kept), trailing blanks of each
 * line and both ends trimmed, at most 3 blank lines in a row.
 */
export function cleanMultiLine(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{5,}/g, "\n\n\n\n")
    .trim()
}

/** The body's `payrollPeriodId`: a period id only — "All periods" / "Without a period" send nothing. */
export function periodBodyField(filter: PayrollPeriodFilter | null): string | undefined {
  return filter && filter !== PAYROLL_PERIOD_ALL && filter !== PAYROLL_PERIOD_NONE ? filter : undefined
}

function party(draft: PartyDraft): InvoiceParty | undefined {
  const name = cleanSingleLine(draft.name)
  const address = cleanMultiLine(draft.address)
  const email = cleanSingleLine(draft.email)
  if (!name && !address && !email) return undefined
  return {
    ...(name ? { name } : {}),
    ...(address ? { address } : {}),
    ...(email ? { email } : {}),
  }
}

function text(value: string, multiLine = false): string | undefined {
  const cleaned = multiLine ? cleanMultiLine(value) : cleanSingleLine(value)
  return cleaned || undefined
}

export interface RequestContext {
  clientId: number
  periodFilter: PayrollPeriodFilter | null
  profile: BillingProfileResponse | null | undefined
}

export function buildInvoiceRequest(doc: InvoiceDoc, ctx: RequestContext): CreateInvoiceRequest {
  const items: InvoiceLineItemRequest[] = doc.lines.map((line) => {
    const groupLabel = cleanSingleLine(line.groupLabel ?? "")
    return {
      taskId: line.kind === "task" ? line.taskId : null,
      description: cleanMultiLine(line.description),
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      discountPercent: line.discountPercent && line.discountPercent > 0 ? line.discountPercent : null,
      // The heading the line prints under (consecutive lines with one label share it); absent = none.
      ...(groupLabel ? { groupLabel } : {}),
    }
  })
  const due = dueDateOf(doc)
  const discount = doc.discountValue && doc.discountValue > 0 ? doc.discountValue : null
  const tax = doc.taxPercent && doc.taxPercent > 0 ? doc.taxPercent : null
  const currency =
    doc.currency && doc.currency !== profileCurrencyCode(ctx.profile) ? printedCurrencyFor(doc.currency) : undefined
  const email = doc.sendEmail ? cleanSingleLine(effectiveSendTo(doc)) : ""
  const billTo = party(doc.billTo)
  const issuer = party(doc.issuer)
  const body: CreateInvoiceRequest = {
    clientId: ctx.clientId,
    taskIds: [...new Set(billedTaskIds(doc.lines))].sort(),
    billingProfileId: doc.billingProfileId,
    requestedDepositDeduction: doc.useDeposit ? Math.max(0, doc.depositAmount) : 0,
    // API-CONTRACT §2: always the date shown on the paper (the server's "now" may already be another day).
    issueDate: `${doc.issueDate}T00:00:00`,
    ...(due ? { dueDate: `${due}T00:00:00` } : {}),
    ...(email ? { clientEmail: email } : {}),
    ...(periodBodyField(ctx.periodFilter) ? { payrollPeriodId: periodBodyField(ctx.periodFilter) } : {}),
    items,
    ...(text(doc.invoiceNumber) ? { invoiceNumber: text(doc.invoiceNumber) } : {}),
    ...(text(doc.title) ? { title: text(doc.title) } : {}),
    ...(text(doc.dueDateLabel) ? { dueDateLabel: text(doc.dueDateLabel) } : {}),
    ...(text(doc.poReference) ? { poReference: text(doc.poReference) } : {}),
    ...(text(doc.notes, true) ? { notes: text(doc.notes, true) } : {}),
    ...(text(doc.terms, true) ? { terms: text(doc.terms, true) } : {}),
    ...(text(doc.paymentLink) ? { paymentLink: text(doc.paymentLink) } : {}),
    ...(discount !== null
      ? doc.discountMode === "percent"
        ? { discountPercent: discount }
        : { discountAmount: discount }
      : {}),
    ...(tax !== null ? { taxPercent: tax } : {}),
    ...(currency ? { currency } : {}),
    ...(billTo ? { billTo } : {}),
    ...(issuer ? { issuer } : {}),
  }
  return body
}

/** A stable fingerprint of a body: the same body always gives the same string (keys are built in a fixed order). */
export function requestSignature(body: CreateInvoiceRequest): string {
  return JSON.stringify(body)
}

/** A fresh Idempotency-Key for one Create click. */
export function newIdempotencyKey(): string {
  return uuidv4()
}

/** A key for a new manual line. */
export function newLineKey(): string {
  return `line:${uuidv4()}`
}
