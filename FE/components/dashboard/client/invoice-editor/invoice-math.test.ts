import { describe, expect, it } from "vitest"

import { CLIENT, fakePreview, task } from "@/lib/test-fixtures/invoice-editor"

import {
  computeFigures,
  currencyCodeOf,
  currencyScaleOf,
  figureMismatches,
  printedCurrencyFor,
  serverFigures,
  sheetCurrency,
} from "./invoice-math"
import { initialDoc, manualLine, taskLine, type InvoiceDoc } from "./invoice-model"
import { buildInvoiceRequest } from "./invoice-request"

function doc(overrides: Partial<InvoiceDoc> = {}): InvoiceDoc {
  return {
    ...initialDoc({ today: "2026-10-19", client: CLIENT, duePreset: "receipt", grouped: false, sendEmail: false }),
    billingProfileId: "bp-1",
    lines: [taskLine(task()), { ...manualLine("m-1"), description: "Rush", quantity: 2, unitPrice: 75.5 }],
    ...overrides,
  }
}

describe("computeFigures (the server's formula, API-CONTRACT §4)", () => {
  it("sums the lines, takes the discount before tax, and nets the capped deposit out of Total Due", () => {
    const f = computeFigures(
      doc({ discountMode: "percent", discountValue: 10, taxPercent: 8, useDeposit: true, depositAmount: 5000 }),
      { scale: 2, depositBalance: 200 },
    )
    expect(f.lineAmounts).toEqual([300, 151])
    expect(f.subtotal).toBe(451)
    expect(f.discountPercent).toBe(10)
    expect(f.discountAmount).toBe(45.1)
    expect(f.taxAmount).toBe(32.47) // (451 − 45.10) × 8% = 32.472 → 32.47
    expect(f.payable).toBe(438.37)
    expect(f.deposit).toBe(200) // capped at the balance
    expect(f.totalDue).toBe(238.37)
  })

  it("never takes more deposit than the invoice is worth: a $0 invoice stays at $0", () => {
    const f = computeFigures(doc({ useDeposit: true, depositAmount: 900 }), { scale: 2, depositBalance: 1000 })
    expect(f.deposit).toBe(451)
    expect(f.totalDue).toBe(0)
  })

  it("rounds each line HALF_UP, with its own discount", () => {
    const lines = [{ ...manualLine("a"), description: "x", quantity: 3, unitPrice: 33.335, discountPercent: 7.5 }]
    // 3 × 33.335 × 0.925 = 92.504625 → 92.50
    expect(computeFigures(doc({ lines }), { scale: 2, depositBalance: 0 }).lineAmounts).toEqual([92.5])
    // 1.005 → 1.01 (no float drift)
    const half = [{ ...manualLine("b"), description: "x", quantity: 1, unitPrice: 1.005, discountPercent: null }]
    expect(computeFigures(doc({ lines: half }), { scale: 2, depositBalance: 0 }).subtotal).toBe(1.01)
  })

  it("works in whole dong for VND", () => {
    const lines = [{ ...manualLine("a"), description: "x", quantity: 1, unitPrice: 1_250_000, discountPercent: 3 }]
    const f = computeFigures(doc({ lines, taxPercent: 10 }), { scale: 0, depositBalance: 0 })
    expect(f.subtotal).toBe(1_212_500)
    expect(f.taxAmount).toBe(121_250)
  })

  it("an amount discount is taken as typed (validation flags one above the subtotal)", () => {
    const f = computeFigures(doc({ discountMode: "amount", discountValue: 51 }), { scale: 2, depositBalance: 0 })
    expect(f.discountPercent).toBeNull()
    expect(f.discountAmount).toBe(51)
    expect(f.totalDue).toBe(400)
  })
})

describe("server figures and the mismatch flag", () => {
  it("agrees with the fake server for the same body", () => {
    const d = doc({ discountMode: "percent", discountValue: 10, taxPercent: 8, useDeposit: true, depositAmount: 100 })
    const local = computeFigures(d, { scale: 2, depositBalance: 1000 })
    const body = buildInvoiceRequest(d, { clientId: 7, periodFilter: null, profile: null })
    const server = serverFigures(fakePreview(body), local)
    expect(figureMismatches(server, local, 2)).toEqual([])
  })

  it("names every row that differs by a cent or more, in sheet order", () => {
    const d = doc()
    const local = computeFigures(d, { scale: 2, depositBalance: 1000 })
    const body = buildInvoiceRequest(d, { clientId: 7, periodFilter: null, profile: null })
    const server = serverFigures(fakePreview(body, { bump: 0.01 }), local)
    expect(figureMismatches(server, local, 2).map((m) => m.row)).toEqual(["subtotal", "totalDue"])
    const tiny = serverFigures(fakePreview(body, { bump: 0.004 }), local)
    expect(figureMismatches(tiny, local, 2)).toEqual([])
  })
})

describe("currency", () => {
  it("reads the dong in every spelling and prints VND (the PDF font has no ₫)", () => {
    for (const mark of ["VND", "vnd", "₫", "đ", "VNĐ"]) {
      expect(currencyScaleOf(mark)).toBe(0)
      expect(currencyCodeOf(mark)).toBe("VND")
    }
    expect(printedCurrencyFor("VND")).toBe("VND")
    expect(currencyScaleOf("$")).toBe(2)
    expect(currencyCodeOf("$")).toBe("USD")
    expect(currencyCodeOf("€")).toBe("EUR")
    expect(currencyCodeOf("Kr")).toBeNull()
  })

  it("prints the profile's own currency unless another one is picked", () => {
    const profile = { currency: "$" } as never
    expect(sheetCurrency({ currency: "" }, profile)).toBe("$")
    expect(sheetCurrency({ currency: "USD" }, profile)).toBe("$")
    expect(sheetCurrency({ currency: "EUR" }, profile)).toBe("€")
    expect(sheetCurrency({ currency: "" }, null)).toBe("")
  })

  it("prints a profile's dong symbol as VND, as the server freezes it (the PDF font has no ₫ / Đ)", () => {
    for (const dong of ["₫", "đ", "VNĐ", "VND"]) {
      expect(sheetCurrency({ currency: "" }, { currency: dong } as never)).toBe("VND")
      expect(sheetCurrency({ currency: "VND" }, { currency: dong } as never)).toBe("VND")
    }
    expect(sheetCurrency({ currency: "USD" }, { currency: "₫" } as never)).toBe("$")
    // A blank profile currency prints no unit, as the server does.
    expect(sheetCurrency({ currency: "" }, { currency: "" } as never)).toBe("")
    expect(sheetCurrency({ currency: "USD" }, { currency: " " } as never)).toBe("")
  })
})
