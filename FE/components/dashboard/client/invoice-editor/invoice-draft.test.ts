import { describe, expect, it } from "vitest"

import { CLIENT, task } from "@/lib/test-fixtures/invoice-editor"

import { draftPayload, parseInvoiceDraft } from "./invoice-draft"
import { initialDoc, taskLine } from "./invoice-model"

const base = initialDoc({ today: "2026-10-19", client: CLIENT, duePreset: "net15", grouped: false, sendEmail: false })

describe("invoice draft", () => {
  it("round-trips the document without task prices (they are read again)", () => {
    const doc = { ...base, notes: "Hi", lines: [taskLine(task())], pendingAutoFill: false }
    const stored = JSON.parse(JSON.stringify(draftPayload(7, doc)))
    expect(stored.doc.lines[0].source.price).toBeNull()
    const parsed = parseInvoiceDraft(stored, 7, base)
    expect(parsed?.doc.notes).toBe("Hi")
    expect(parsed?.doc.lines[0].unitPrice).toBe(300)
    expect(parsed?.doc.pendingAutoFill).toBe(false)
  })

  it("is never read for another client, or when it isn't a draft of this shape", () => {
    const stored = draftPayload(7, base)
    expect(parseInvoiceDraft(stored, 8, base)).toBeNull()
    expect(parseInvoiceDraft({ clientId: 7, doc: { lines: "x" } }, 7, base)).toBeNull()
    expect(parseInvoiceDraft({ clientId: 7, doc: { ...base, duePreset: "net99" } }, 7, base)).toBeNull()
    expect(parseInvoiceDraft(null, 7, base)).toBeNull()
  })

  it("reads lines stored before headings existed as lines without one", () => {
    const { groupLabel: _label, ...olderLine } = taskLine(task())
    void _label
    const parsed = parseInvoiceDraft({ clientId: 7, doc: { ...base, lines: [olderLine] } }, 7, base)
    expect(parsed?.doc.lines[0].groupLabel).toBe("")
  })

  it("fills a field an older build didn't store from the opening document", () => {
    const { terms: _terms, ...older } = base
    void _terms
    const parsed = parseInvoiceDraft({ clientId: 7, doc: older }, 7, { ...base, terms: "" })
    expect(parsed?.doc.terms).toBe("")
  })
})
