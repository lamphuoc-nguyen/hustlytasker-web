import { describe, expect, it } from "vitest"

import { CLIENT, createdInvoice, task } from "@/lib/test-fixtures/invoice-editor"

import { COPY } from "./invoice-copy"
import {
  addHeadings,
  addTask,
  applyPrefill,
  autoFill,
  billedTaskIds,
  clearPrefill,
  dueDateOf,
  duplicateLine,
  groupTaskLines,
  groupingOf,
  headingAt,
  headingRun,
  initialDoc,
  lastInvoiceDefaults,
  manualLine,
  moveLine,
  prefillFields,
  projectNames,
  reconcileWithTasks,
  removeLine,
  removeTasks,
  renameHeading,
  setGrouping,
  switchPeriod,
  taskLineEdited,
  ungroupAll,
  ungroupLine,
  updateLine,
  type InvoiceDoc,
} from "./invoice-model"

const ctx = { scale: 2, names: projectNames(CLIENT), clientName: CLIENT.name }
const A = task({ id: "a", title: "A", jobPriceUSD: 100 })
const B = task({ id: "b", title: "B", jobPriceUSD: 50.5, clientId: 8 })
const C = task({ id: "c", title: "C", jobPriceUSD: 25 })
const UNPRICED = task({ id: "u", title: "U", jobPriceUSD: null })

function start(): InvoiceDoc {
  return initialDoc({ today: "2026-10-19", client: CLIENT, duePreset: "receipt", grouped: false, sendEmail: false })
}

describe("tasks and lines", () => {
  it("the opening ticks every priced task, once", () => {
    const doc = autoFill(start(), [A, B, UNPRICED], ctx)
    expect(doc.pendingAutoFill).toBe(false)
    expect(doc.lines.map((l) => l.taskId)).toEqual(["a", "b"])
    expect(autoFill(doc, [A], ctx).lines).toHaveLength(2)
  })

  it("a ticked task goes after the task lines, before the manual ones", () => {
    let doc = autoFill(start(), [A], ctx)
    doc = { ...doc, lines: [...doc.lines, { ...manualLine("m"), description: "Fee" }] }
    doc = addTask(doc, B, ctx)
    expect(doc.lines.map((l) => l.key)).toEqual(["task:a", "task:b", "m"])
  })

  it("unticking takes the task's line off", () => {
    const doc = removeTasks(autoFill(start(), [A, B], ctx), ["a"], 2)
    expect(billedTaskIds(doc.lines)).toEqual(["b"])
  })

  it("duplicating makes a manual copy right below; remove and move work by key", () => {
    let doc = autoFill(start(), [A, B], ctx)
    doc = duplicateLine(doc, "task:a", "copy")
    expect(doc.lines.map((l) => [l.key, l.kind, l.taskId])).toEqual([
      ["task:a", "task", "a"],
      ["copy", "manual", null],
      ["task:b", "task", "b"],
    ])
    doc = moveLine(doc, "task:b", 0)
    expect(doc.lines[0].key).toBe("task:b")
    doc = removeLine(doc, "copy")
    expect(doc.lines.map((l) => l.key)).toEqual(["task:b", "task:a"])
  })

  it("a task line is Edited when its description or rate differs from the task", () => {
    const doc = autoFill(start(), [A], ctx)
    expect(taskLineEdited(doc.lines[0])).toBe(false)
    expect(taskLineEdited(updateLine(doc, "task:a", { unitPrice: 99 }).lines[0])).toBe(true)
  })
})

describe("group lines by project (UX-SPEC §7.8)", () => {
  it("one line per project at its first member's place, priced at the members' total; ungroup is lossless", () => {
    let doc = autoFill(start(), [A, B, C], ctx)
    doc = updateLine(doc, "task:a", { quantity: 2, discountPercent: 10 }) // 180
    const grouped = groupTaskLines(doc, ctx)
    expect(grouped.lines.map((l) => [l.kind, l.description, l.unitPrice])).toEqual([
      ["group", COPY.groupDescription("Northwind", 2), 205],
      ["group", COPY.groupDescription("Northwind Coffee", 1), 50.5],
    ])
    expect(billedTaskIds(grouped.lines).sort()).toEqual(["a", "b", "c"])
    // Every line comes back exactly as it was (qty, rate, discount), each project's lines where its group was.
    const back = ungroupAll(grouped).lines
    expect(back.map((l) => l.key)).toEqual(["task:a", "task:c", "task:b"])
    expect([...back].sort((x, y) => x.key.localeCompare(y.key))).toEqual(
      [...doc.lines].sort((x, y) => x.key.localeCompare(y.key)),
    )
    expect(ungroupLine(grouped, "group:7").lines.map((l) => l.key)).toEqual(["task:a", "task:c", "group:8"])
  })

  it("follows its tasks until its rate is set by hand, then warns when they change", () => {
    let doc = groupTaskLines(autoFill(start(), [A], ctx), ctx)
    doc = addTask(doc, C, ctx)
    expect(doc.lines[0].unitPrice).toBe(125)
    expect(doc.lines[0].description).toBe(COPY.groupDescription("Northwind", 2))
    doc = updateLine(doc, "group:7", { unitPrice: 110 })
    expect(doc.lines[0].priceFromTasks).toBe(false)
    doc = removeTasks(doc, ["c"], 2)
    expect(doc.lines[0].unitPrice).toBe(110)
    expect(doc.lines[0].membersChanged).toBe(true)
    expect(removeTasks(doc, ["a"], 2).lines).toEqual([])
  })
})

describe("headings by project (API-CONTRACT items[].groupLabel)", () => {
  const labels = (doc: InvoiceDoc) => doc.lines.map((l) => [l.key, l.groupLabel])

  it("brings each project's lines together under its name; a manual line joins the heading above it", () => {
    let doc = autoFill(start(), [A, B, C], ctx)
    doc = { ...doc, lines: [{ ...manualLine("top"), description: "Retainer" }, ...doc.lines.slice(0, 2), { ...manualLine("m"), description: "Fee" }, doc.lines[2]] }
    const headed = addHeadings(doc, ctx)
    expect(headed.headings).toBe(true)
    expect(labels(headed)).toEqual([
      ["top", ""],
      ["task:a", "Northwind"],
      ["task:c", "Northwind"],
      ["task:b", "Northwind Coffee"],
      ["m", "Northwind Coffee"],
    ])
    // A heading prints where its label starts (the PDF's rule), once per run.
    expect(headed.lines.map((_, i) => headingAt(headed.lines, i))).toEqual([null, "Northwind", null, "Northwind Coffee", null])
    expect(headingRun(headed.lines, 1)).toEqual(["task:a", "task:c"])
  })

  it("a ticked task goes under its project's heading, or opens a new one", () => {
    let doc = addHeadings(autoFill(start(), [A, B], ctx), ctx)
    doc = addTask(doc, C, ctx)
    expect(labels(doc)).toEqual([
      ["task:a", "Northwind"],
      ["task:c", "Northwind"],
      ["task:b", "Northwind Coffee"],
    ])
    const fresh = addHeadings(autoFill(start(), [A], ctx), ctx)
    expect(labels(addTask(fresh, B, ctx))).toEqual([
      ["task:a", "Northwind"],
      ["task:b", "Northwind Coffee"],
    ])
  })

  it("a moved line goes under the heading it lands under; renaming renames the run; blank removes it", () => {
    let doc = addHeadings(autoFill(start(), [A, C, B], ctx), ctx)
    doc = moveLine(doc, "task:b", 1)
    expect(labels(doc)).toEqual([
      ["task:a", "Northwind"],
      ["task:b", "Northwind"],
      ["task:c", "Northwind"],
    ])
    doc = moveLine(doc, "task:c", 0)
    expect(doc.lines[0]).toMatchObject({ key: "task:c", groupLabel: "Northwind" })
    doc = renameHeading(doc, "task:c", "  Video  ")
    expect(doc.lines.every((l) => l.groupLabel === "Video")).toBe(true)
    expect(renameHeading(doc, "task:c", "").lines.every((l) => l.groupLabel === "")).toBe(true)
    // Without headings, a move changes nothing but the order.
    const plain = moveLine(autoFill(start(), [A, B], ctx), "task:b", 0)
    expect(labels(plain)).toEqual([
      ["task:b", ""],
      ["task:a", ""],
    ])
  })

  it("switches between Off, Headings and One line without losing a line", () => {
    const doc = autoFill(start(), [A, B, C], ctx)
    const headed = setGrouping(doc, "headings", ctx)
    expect(groupingOf(headed)).toBe("headings")
    const grouped = setGrouping(headed, "lines", ctx)
    expect(groupingOf(grouped)).toBe("lines")
    expect(grouped.lines.every((l) => l.kind === "group" && l.groupLabel === "")).toBe(true)
    const back = setGrouping(grouped, "off", ctx)
    expect(groupingOf(back)).toBe("off")
    expect(back.lines.map((l) => [l.key, l.groupLabel])).toEqual([
      ["task:a", ""],
      ["task:c", ""],
      ["task:b", ""],
    ])
    expect(billedTaskIds(back.lines).sort()).toEqual(["a", "b", "c"])
  })

  it("a duplicated line stays under the same heading", () => {
    const doc = duplicateLine(addHeadings(autoFill(start(), [A, B], ctx), ctx), "task:b", "copy")
    expect(doc.lines.find((l) => l.key === "copy")?.groupLabel).toBe("Northwind Coffee")
  })
})

describe("periods, drafts and stale tasks", () => {
  it("switching period keeps the manual lines and waits for the new list", () => {
    let doc = autoFill(start(), [A], ctx)
    doc = { ...doc, lines: [...doc.lines, { ...manualLine("m"), description: "Fee" }] }
    const next = switchPeriod(doc, "pp-sep")
    expect(next.lines.map((l) => l.key)).toEqual(["m"])
    expect(next.period).toBe("pp-sep")
    expect(next.pendingAutoFill).toBe(true)
  })

  it("reconciling drops tasks no longer billable; a group that lost them all keeps its text as a manual line", () => {
    const grouped = groupTaskLines(autoFill(start(), [A, B], ctx), ctx)
    const { doc, dropped } = reconcileWithTasks(grouped, [A], 2)
    expect(dropped).toBe(1)
    expect(doc.lines.map((l) => [l.kind, l.description])).toEqual([
      ["group", COPY.groupDescription("Northwind", 1)],
      ["manual", COPY.groupDescription("Northwind Coffee", 1)],
    ])
  })
})

describe("the client's last invoice as the starting point", () => {
  const issued = (number: string, issueDate: string, extra: Record<string, unknown> = {}) => ({
    ...createdInvoice({ clientId: 7, taskIds: [], billingProfileId: "bp-1", requestedDepositDeduction: 0 }),
    invoiceNumber: number,
    issueDate,
    ...extra,
  })

  it("reads the newest invoice that carries sheet details, skipping void ones and older builds' invoices", () => {
    const invoices = [
      issued("INV-OLD", "2026-08-01T00:00:00", { terms: "Old terms", billTo: { name: null, address: "Old St", email: null } }),
      issued("INV-NEW", "2026-10-01T00:00:00", {
        terms: "Net 15",
        paymentLink: "https://pay.example.com",
        billTo: { name: "Northwind Ltd", address: "1 Harbour Rd", email: "ap@northwind.test" },
        issuer: { name: "Acme", address: "12 Main St", email: null },
      }),
      issued("INV-VOID", "2026-10-10T00:00:00", { status: "VOID", terms: "Voided" }),
      issued("INV-LEGACY", "2026-10-12T00:00:00"),
    ]
    const prefill = lastInvoiceDefaults(invoices)
    expect(prefill?.invoiceNumber).toBe("INV-NEW")
    expect(prefill && prefillFields(prefill)).toEqual(["issuer.address", "billTo.address", "billTo.email", "terms", "paymentLink"])
    const doc = applyPrefill(start(), prefill)
    // Names are never repeated: the current agency and client names print by default.
    expect(doc.billTo).toEqual({ name: "Northwind", address: "1 Harbour Rd", email: "ap@northwind.test" })
    expect(doc.issuer).toEqual({ name: "", address: "12 Main St", email: "" })
    expect([doc.terms, doc.paymentLink]).toEqual(["Net 15", "https://pay.example.com"])
    expect(lastInvoiceDefaults([issued("INV-LEGACY", "2026-10-12T00:00:00")])).toBeNull()
    expect(lastInvoiceDefaults(null)).toBeNull()
  })

  it("never takes another client's invoice (a late list for the client shown before)", () => {
    const other = { ...issued("INV-OTHER", "2026-10-15T00:00:00", { terms: "Other terms" }), clientId: 99 }
    const mine = issued("INV-MINE", "2026-10-01T00:00:00", { terms: "Net 15" })
    expect(lastInvoiceDefaults([other, mine], 7)?.invoiceNumber).toBe("INV-MINE")
    expect(lastInvoiceDefaults([other], 7)).toBeNull()
  })

  it("Clear them blanks only what still holds the prefilled text", () => {
    const prefill = lastInvoiceDefaults([issued("INV-1", "2026-10-01T00:00:00", { terms: "Net 15", paymentLink: "https://p.example" })])
    if (!prefill) throw new Error("expected a prefill")
    const doc = { ...applyPrefill(start(), prefill), terms: "Net 30 — changed" }
    const cleared = clearPrefill(doc, prefill)
    expect(cleared.terms).toBe("Net 30 — changed")
    expect(cleared.paymentLink).toBe("")
  })
})

describe("due dates", () => {
  it("prints On Receipt (null), Net N from the issue date, or the custom date", () => {
    const doc = start()
    expect(dueDateOf(doc)).toBeNull()
    expect(dueDateOf({ ...doc, duePreset: "net7" })).toBe("2026-10-26")
    expect(dueDateOf({ ...doc, duePreset: "net30" })).toBe("2026-11-18")
    expect(dueDateOf({ ...doc, duePreset: "custom", customDueDate: "2026-12-24" })).toBe("2026-12-24")
    expect(dueDateOf({ ...doc, duePreset: "custom", customDueDate: "" })).toBeNull()
  })
})
