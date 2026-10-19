import { describe, expect, it } from "vitest"

import { CLIENT } from "@/lib/test-fixtures/invoice-editor"

import { initialDoc, type InvoiceDoc } from "./invoice-model"
import { editorReducer, HISTORY_LIMIT, initialHistory } from "./use-invoice-editor"

const base = initialDoc({ today: "2026-10-19", client: CLIENT, duePreset: "receipt", grouped: false, sendEmail: false })
const setNotes = (notes: string) => (d: InvoiceDoc) => ({ ...d, notes })

describe("editorReducer — undo / redo (UX-SPEC §7.6)", () => {
  it("records each change as a step, undoes and redoes it, and a new step clears redo", () => {
    let s = initialHistory(base)
    s = editorReducer(s, { type: "commit", label: "changed the notes", update: setNotes("a") })
    s = editorReducer(s, { type: "commit", label: "changed the notes", update: setNotes("b") })
    expect(s.dirty).toBe(true)
    s = editorReducer(s, { type: "undo" })
    expect(s.present.notes).toBe("a")
    expect(s.lastHistory).toMatchObject({ kind: "undo", label: "changed the notes" })
    s = editorReducer(s, { type: "redo" })
    expect(s.present.notes).toBe("b")
    s = editorReducer(s, { type: "undo" })
    s = editorReducer(s, { type: "commit", label: "x", update: setNotes("c") })
    expect(s.future).toEqual([])
  })

  it("ignores a change that changes nothing", () => {
    const s = initialHistory(base)
    expect(editorReducer(s, { type: "commit", label: "x", update: (d) => ({ ...d }) })).toBe(s)
  })

  it("keeps at most 100 steps", () => {
    let s = initialHistory(base)
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) {
      s = editorReducer(s, { type: "commit", label: "x", update: setNotes(String(i)) })
    }
    expect(s.past).toHaveLength(HISTORY_LIMIT)
  })

  it("automatic setup is not a step and not an edit; amendAll reaches the history too", () => {
    let s = initialHistory(base)
    s = editorReducer(s, { type: "amend", update: setNotes("auto") })
    expect(s.past).toEqual([])
    expect(s.dirty).toBe(false)
    s = editorReducer(s, { type: "commit", label: "x", update: (d) => ({ ...d, title: "T" }) })
    s = editorReducer(s, { type: "amendAll", update: (d) => ({ ...d, poReference: "PO" }) })
    expect(s.present.poReference).toBe("PO")
    expect(s.past[0].doc.poReference).toBe("PO")
  })

  it("a popover's live changes become one step from where it opened", () => {
    let s = initialHistory(base)
    const opened = s.present
    s = editorReducer(s, { type: "amend", update: (d) => ({ ...d, taxPercent: 5 }) })
    s = editorReducer(s, { type: "amend", update: (d) => ({ ...d, taxPercent: 8 }) })
    s = editorReducer(s, { type: "record", from: opened, label: "changed the tax" })
    expect(s.past).toHaveLength(1)
    s = editorReducer(s, { type: "undo" })
    expect(s.present.taxPercent).toBeNull()
  })

  it("a step can carry an id (a toast undoes only its own step) and can leave the editor clean (Discard)", () => {
    let s = initialHistory(base, true)
    s = editorReducer(s, { type: "commit", label: "discarded", update: setNotes("fresh"), options: { clean: true } })
    expect(s.dirty).toBe(false)
    expect(s.past).toHaveLength(1)
    s = editorReducer(s, { type: "commit", label: "grouped", update: setNotes("g"), options: { id: "toast-1" } })
    expect(s.dirty).toBe(true)
    expect(s.past.at(-1)?.id).toBe("toast-1")
    s = editorReducer(s, { type: "commit", label: "notes", update: setNotes("n") })
    expect(s.past.at(-1)?.id).toBeUndefined()
  })
})
