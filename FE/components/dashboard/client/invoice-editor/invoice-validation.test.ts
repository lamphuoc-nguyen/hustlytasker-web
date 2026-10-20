import { describe, expect, it } from "vitest"

import { ApiError } from "@/lib/api"
import { CLIENT, task } from "@/lib/test-fixtures/invoice-editor"

import { COPY } from "./invoice-copy"
import { initialDoc, manualLine, taskLine, type InvoiceDoc } from "./invoice-model"
import {
  editorFieldOf,
  errorFieldIssues,
  previewIssues,
  printedDefaultIssues,
  validateSheet,
  type ValidationContext,
} from "./invoice-validation"

const ctx: ValidationContext = {
  today: "2026-10-19",
  depositBalance: 100,
  subtotal: "$300.00",
  subtotalValue: 300,
  currencyCode: "USD",
  amountExample: "120.50",
}

function doc(overrides: Partial<InvoiceDoc> = {}): InvoiceDoc {
  return {
    ...initialDoc({ today: "2026-10-19", client: CLIENT, duePreset: "receipt", grouped: false, sendEmail: false }),
    lines: [taskLine(task())],
    ...overrides,
  }
}

const messages = (d: InvoiceDoc, c = ctx) => validateSheet(d, c).map((i) => [i.field, i.message])

describe("validateSheet (UX-SPEC §18.2, mirrors the server)", () => {
  it("passes a plain sheet", () => {
    expect(validateSheet(doc(), ctx)).toEqual([])
  })

  it("checks every line cell, in document order", () => {
    const bad = { ...manualLine("m"), description: " ", quantity: 0, unitPrice: -1, discountPercent: 120 }
    expect(messages(doc({ lines: [taskLine(task()), bad] }))).toEqual([
      ["lines.m.description", COPY.V02],
      ["lines.m.quantity", COPY.V04],
      ["lines.m.unitPrice", COPY.V06],
      ["lines.m.discountPercent", COPY.V07],
    ])
  })

  it("flags a task with no price as a warning only", () => {
    const issues = validateSheet(doc({ lines: [taskLine(task({ jobPriceUSD: null }))] }), ctx)
    expect(issues).toEqual([{ field: "lines.task:t-1.unitPrice", message: COPY.V12, severity: "warning" }])
  })

  it("checks emails, the number, the link, the dates", () => {
    expect(
      messages(
        doc({
          issuer: { name: "", address: "", email: "nope" },
          billTo: { name: "N", address: "", email: "a@b" },
          invoiceNumber: "-bad",
          issueDate: "2026-10-19",
          duePreset: "custom",
          customDueDate: "2026-10-01",
          paymentLink: "javascript:alert(1)",
        }),
      ),
    ).toEqual([
      ["issuer.email", COPY.V11],
      ["billTo.email", COPY.V11],
      ["invoiceNumber", COPY.numberFormat],
      ["dueDate", COPY.V15],
      ["paymentLink", COPY.V16],
    ])
    expect(messages(doc({ issueDate: "2028-01-01" }))).toEqual([["issueDate", COPY.issueDateRange]])
  })

  it("checks the discount, the tax and the deposit", () => {
    expect(messages(doc({ discountMode: "amount", discountValue: 301 }))).toEqual([["discount", COPY.V09("$300.00")]])
    expect(messages(doc({ discountMode: "percent", discountValue: 101 }))).toEqual([["discount", COPY.V07]])
    expect(messages(doc({ taxPercent: 150 }))).toEqual([["tax", COPY.V10]])
    expect(messages(doc({ useDeposit: true, depositAmount: 101 }))).toEqual([["deposit", COPY.V13]])
  })

  it("only whole dong in VND", () => {
    const lines = [{ ...manualLine("m"), description: "x", unitPrice: 10.5 }]
    expect(messages(doc({ lines }), { ...ctx, currencyCode: "VND", amountExample: "1.250.000" })).toEqual([
      ["lines.m.unitPrice", COPY.V05("1.250.000")],
    ])
  })

  it("warns only about characters the PDF font drops: Vietnamese and ₫ print", () => {
    expect(messages(doc({ notes: "Cảm ơn quý khách — 1.000.000 ₫" }))).toEqual([])
    expect(messages(doc({ notes: "Café — “ok” €5" }))).toEqual([])
    expect(messages(doc({ notes: "Cảm ơn 🙏" }))).toEqual([["notes", COPY.W01("🙏")]])
  })

  it("asks for a valid Send to address only when sending", () => {
    expect(messages(doc({ sendEmail: true, sendTo: "x", sendToEdited: true }))).toEqual([["sendTo", COPY.V11]])
    expect(messages(doc({ sendEmail: false, sendTo: "x", sendToEdited: true }))).toEqual([])
  })
})

describe("server answers → the editor's fields (English only)", () => {
  const keys = ["k0", "k1"]
  const sctx = { subtotal: "$300.00", amountExample: "120.50" }

  it("maps request paths to fields", () => {
    expect(editorFieldOf("items[1].unitPrice", keys)).toBe("lines.k1.unitPrice")
    expect(editorFieldOf("items[0]", keys)).toBe("lines.k0.description")
    expect(editorFieldOf("discountAmount", keys)).toBe("discount")
    expect(editorFieldOf("billTo.email", keys)).toBe("billTo.email")
  })

  it("words the preview's issues and a refused create's fields", () => {
    expect(
      previewIssues(
        [
          { field: "invoiceNumber", code: 1629, message: "đã tồn tại" },
          { field: "dueDate", code: 1631, message: "x" },
          { field: "billingProfileId", code: 1209, message: "x" },
        ],
        keys,
        sctx,
      ).map((i) => [i.field, i.message]),
    ).toEqual([
      ["invoiceNumber", COPY.V14],
      ["dueDate", COPY.V15],
      ["billingProfileId", "Those bank details were deleted. Pick other bank details."],
    ])
    const err = new ApiError(400, "Dữ liệu không hợp lệ: items[0].quantity", 400, { "items[0].quantity": "tối thiểu 1" })
    expect(errorFieldIssues(err, keys, sctx)).toEqual([
      { field: "lines.k0.quantity", message: COPY.V04, severity: "error" },
    ])
    expect(errorFieldIssues(new Error("x"), keys, sctx)).toEqual([])
  })

describe("printedDefaultIssues (W-01 on what prints by default)", () => {
  const bank = {
    beneficiaryName: "CONG TY ABC",
    bankName: "Vietcombank",
    accountNumber: "0011",
    swiftCode: null,
    address: "Số 1 Lê Lợi",
  }

  it("warns about the names printed for blank fields, the bank details and the currency", () => {
    const issues = printedDefaultIssues(doc({ issuer: { name: "", address: "", email: "" }, billTo: { name: "", address: "", email: "" } }), {
      issuerName: "Công ty 東京",
      billToName: "Đức Anh 🙂",
      profile: { ...bank, address: "Số 1 Lê Lợi · ราคา" },
      currency: "฿",
    })
    expect(issues.map((i) => [i.field, i.severity])).toEqual([
      ["issuer.name", "warning"],
      ["billTo.name", "warning"],
      ["billingProfileId", "warning"],
      ["currency", "warning"],
    ])
    expect(issues[0].message).toBe(COPY.W01b("東"))
    expect(issues[1].message).toBe(COPY.W01b("🙂"))
    expect(issues[2].message).toBe(COPY.W01b("ร"))
    expect(issues[3].message).toBe(COPY.W01b("฿"))
  })

  it("says nothing when the name is typed (its own check runs) or everything prints", () => {
    expect(
      printedDefaultIssues(doc({ issuer: { name: "Acme", address: "", email: "" }, billTo: { name: "Northwind", address: "", email: "" } }), {
        issuerName: "Công ty",
        billToName: "Khách",
        profile: bank,
        currency: "₫",
      }),
    ).toEqual([])
  })
})
})
