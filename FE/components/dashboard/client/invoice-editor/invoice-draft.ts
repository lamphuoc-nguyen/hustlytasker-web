import { DUE_PRESETS, type InvoiceDoc, type SheetLine } from "./invoice-model"

/**
 * The invoice editor's local draft (UX-SPEC §15.3), kept by lib/create-task-draft (form "invoice", per user ×
 * workspace × client, 3 minutes after the last save, cleared on sign-out). What is stored: the document as edited.
 * What is not: preview results, bank account numbers (only the profile id) and task prices — the task chips read
 * those again from the unbilled list when the draft is reconciled.
 */

export interface InvoiceDraftData {
  clientId: number
  doc: InvoiceDoc
}

/** The context key of a client's invoice draft. */
export function invoiceDraftContext(clientId: number): string {
  return `project:${clientId}`
}

function withoutTaskPrice(line: SheetLine): SheetLine {
  return {
    ...line,
    source: line.source ? { ...line.source, price: null } : null,
    members: line.members ? line.members.map((m) => ({ ...m, line: withoutTaskPrice(m.line) })) : null,
  }
}

/** What goes into storage. */
export function draftPayload(clientId: number, doc: InvoiceDoc): InvoiceDraftData {
  return { clientId, doc: { ...doc, lines: doc.lines.map(withoutTaskPrice) } }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

const KINDS = new Set(["task", "manual", "group"])

function isLine(value: unknown): value is SheetLine {
  if (!isRecord(value)) return false
  return (
    typeof value.key === "string" &&
    typeof value.kind === "string" &&
    KINDS.has(value.kind) &&
    typeof value.description === "string" &&
    typeof value.quantity === "number" &&
    typeof value.unitPrice === "number" &&
    (value.discountPercent === null || typeof value.discountPercent === "number") &&
    (value.kind !== "task" || typeof value.taskId === "string") &&
    (value.kind !== "group" ||
      (Array.isArray(value.members) && value.members.every((m) => isRecord(m) && typeof m.taskId === "string" && isLine(m.line))))
  )
}

/** A line stored by an older build: the fields it didn't have yet take their defaults. */
function withLineDefaults(line: SheetLine): SheetLine {
  return {
    ...line,
    groupLabel: typeof line.groupLabel === "string" ? line.groupLabel : "",
    members: line.members ? line.members.map((m) => ({ ...m, line: withLineDefaults(m.line) })) : line.members ?? null,
  }
}

function isParty(value: unknown): boolean {
  return (
    isRecord(value) && typeof value.name === "string" && typeof value.address === "string" && typeof value.email === "string"
  )
}

/**
 * Reads a stored draft back for `clientId`, over `base` (the editor's opening document — a field an older build
 * didn't store keeps its opening value). Null when it is someone else's client or not a draft of this shape.
 */
export function parseInvoiceDraft(data: unknown, clientId: number, base: InvoiceDoc): InvoiceDraftData | null {
  if (!isRecord(data) || data.clientId !== clientId || !isRecord(data.doc)) return null
  const doc = data.doc
  if (!Array.isArray(doc.lines) || !doc.lines.every(isLine)) return null
  if (!isParty(doc.issuer) || !isParty(doc.billTo)) return null
  if (typeof doc.duePreset !== "string" || !DUE_PRESETS.includes(doc.duePreset as InvoiceDoc["duePreset"])) return null
  const strings = [
    "title",
    "invoiceNumber",
    "issueDate",
    "customDueDate",
    "dueDateLabel",
    "poReference",
    "notes",
    "terms",
    "paymentLink",
    "billingProfileId",
    "currency",
    "sendTo",
  ] as const
  for (const key of strings) if (key in doc && typeof doc[key] !== "string") return null
  const merged = { ...base, ...(doc as Partial<InvoiceDoc>) } as InvoiceDoc
  merged.lines = merged.lines.map(withLineDefaults)
  // The list is read again on restore; reconcile, don't auto-tick on top of the draft.
  return { clientId, doc: { ...merged, pendingAutoFill: false } }
}
