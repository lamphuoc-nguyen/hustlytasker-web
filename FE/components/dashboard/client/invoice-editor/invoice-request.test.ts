import { describe, expect, it } from "vitest"

import { CLIENT, PROFILE, task } from "@/lib/test-fixtures/invoice-editor"

import {
  autoFill,
  groupTaskLines,
  initialDoc,
  manualLine,
  projectNames,
  setGrouping,
  taskLine,
  type InvoiceDoc,
} from "./invoice-model"
import { buildInvoiceRequest, cleanMultiLine, cleanSingleLine, periodBodyField, requestSignature } from "./invoice-request"

const ctx = { clientId: 7, periodFilter: "pp-oct", profile: PROFILE }

function base(): InvoiceDoc {
  return {
    ...initialDoc({ today: "2026-10-19", client: CLIENT, duePreset: "receipt", grouped: false, sendEmail: false }),
    billingProfileId: "bp-1",
  }
}

describe("buildInvoiceRequest (UX-SPEC §20)", () => {
  it("carries every field edited on the sheet and the panel", () => {
    const doc: InvoiceDoc = {
      ...base(),
      title: "Tax invoice",
      issuer: { name: "Acme", address: "1 Road\r\n\r\nCity  ", email: "a@acme.test" },
      billTo: { name: "Northwind Ltd", address: "Harbour", email: "ap@nw.test" },
      invoiceNumber: " NW-1 ",
      issueDate: "2026-10-19",
      duePreset: "net30",
      dueDateLabel: "Pay by",
      poReference: "PO-7",
      notes: "Thanks",
      terms: "Net 30",
      paymentLink: "https://pay.test/x",
      lines: [
        taskLine(task()),
        { ...manualLine("m"), description: "Rush", quantity: 2, unitPrice: 50, discountPercent: 10 },
      ],
      discountMode: "amount",
      discountValue: 25,
      taxPercent: 8,
      currency: "EUR",
      useDeposit: true,
      depositAmount: 100,
      sendEmail: true,
    }
    expect(buildInvoiceRequest(doc, ctx)).toEqual({
      clientId: 7,
      taskIds: ["t-1"],
      billingProfileId: "bp-1",
      requestedDepositDeduction: 100,
      issueDate: "2026-10-19T00:00:00",
      dueDate: "2026-11-18T00:00:00",
      clientEmail: "ap@nw.test",
      payrollPeriodId: "pp-oct",
      items: [
        { taskId: "t-1", description: "Launch video", quantity: 1, unitPrice: 300, discountPercent: null },
        { taskId: null, description: "Rush", quantity: 2, unitPrice: 50, discountPercent: 10 },
      ],
      invoiceNumber: "NW-1",
      title: "Tax invoice",
      dueDateLabel: "Pay by",
      poReference: "PO-7",
      notes: "Thanks",
      terms: "Net 30",
      paymentLink: "https://pay.test/x",
      discountAmount: 25,
      taxPercent: 8,
      currency: "€",
      billTo: { name: "Northwind Ltd", address: "Harbour", email: "ap@nw.test" },
      issuer: { name: "Acme", address: "1 Road\n\nCity", email: "a@acme.test" },
    })
  })

  it("leaves defaults out: blank texts, due on receipt, no discount / tax, the profile's currency, no email", () => {
    const body = buildInvoiceRequest({ ...base(), lines: [taskLine(task())] }, { ...ctx, periodFilter: "all" })
    expect(Object.keys(body).sort()).toEqual(
      ["billTo", "billingProfileId", "clientId", "issueDate", "items", "requestedDepositDeduction", "taskIds"].sort(),
    )
    expect(body.billTo).toEqual({ name: "Northwind" })
  })

  it("sends the percent discount as a percent, and a custom due date as is", () => {
    const body = buildInvoiceRequest(
      { ...base(), discountMode: "percent", discountValue: 12.5, duePreset: "custom", customDueDate: "2026-12-01" },
      ctx,
    )
    expect(body.discountPercent).toBe(12.5)
    expect(body.discountAmount).toBeUndefined()
    expect(body.dueDate).toBe("2026-12-01T00:00:00")
  })

  it("bills the members of a group line (one free line for several tasks)", () => {
    const names = projectNames(CLIENT)
    const lineCtx = { scale: 2, names, clientName: CLIENT.name }
    const filled = autoFill(base(), [task(), task({ id: "t-2", title: "B", jobPriceUSD: 100 })], lineCtx)
    const grouped = groupTaskLines(filled, lineCtx)
    const body = buildInvoiceRequest(grouped, ctx)
    expect(body.taskIds).toEqual(["t-1", "t-2"])
    expect(body.items).toEqual([
      { taskId: null, description: "Production services — Northwind (2 tasks)", quantity: 1, unitPrice: 400, discountPercent: null },
    ])
  })

  it("sends each line's heading as its groupLabel (none = left out)", () => {
    const lineCtx = { scale: 2, names: projectNames(CLIENT), clientName: CLIENT.name }
    const filled = autoFill(
      base(),
      [task(), task({ id: "t-2", title: "B", jobPriceUSD: 100, clientId: 8 })],
      lineCtx,
    )
    const headed = setGrouping(filled, "headings", lineCtx)
    const body = buildInvoiceRequest(
      { ...headed, lines: [...headed.lines, { ...manualLine("m"), description: "Rush", unitPrice: 5 }] },
      ctx,
    )
    expect(body.items?.map((i) => i.groupLabel)).toEqual(["Northwind", "Northwind Coffee", undefined])
    expect(body.items?.[2]).not.toHaveProperty("groupLabel")
  })

  it("follows the Bill to email until another address is typed", () => {
    const doc = { ...base(), sendEmail: true, billTo: { name: "", address: "", email: "a@b.co" } }
    expect(buildInvoiceRequest(doc, ctx).clientEmail).toBe("a@b.co")
    expect(buildInvoiceRequest({ ...doc, sendTo: "x@y.co", sendToEdited: true }, ctx).clientEmail).toBe("x@y.co")
    expect(buildInvoiceRequest({ ...doc, sendEmail: false }, ctx).clientEmail).toBeUndefined()
  })

  it("is the same JSON for the same sheet (the preview's signature)", () => {
    const doc = { ...base(), lines: [taskLine(task())] }
    expect(requestSignature(buildInvoiceRequest(doc, ctx))).toBe(requestSignature(buildInvoiceRequest({ ...doc }, ctx)))
  })
})

describe("text cleaning (plain text only — no markup ever reaches the PDF)", () => {
  it("drops control characters and line breaks from one-line text", () => {
    expect(cleanSingleLine("  A\u0000B\u0007\nC\t ")).toBe("AB C")
  })

  it("keeps line breaks in multi-line text, normalised and trimmed, at most 3 blank lines", () => {
    expect(cleanMultiLine("a  \r\nb\r\rc\n\n\n\n\n\nd\u001b ")).toBe("a\nb\n\nc\n\n\n\nd")
  })

  it("keeps markup as literal text", () => {
    expect(cleanSingleLine("<b>bold</b>")).toBe("<b>bold</b>")
  })
})

describe("periodBodyField", () => {
  it("sends a period id only", () => {
    expect(periodBodyField("pp-oct")).toBe("pp-oct")
    expect(periodBodyField("all")).toBeUndefined()
    expect(periodBodyField("none")).toBeUndefined()
    expect(periodBodyField(null)).toBeUndefined()
  })
})
