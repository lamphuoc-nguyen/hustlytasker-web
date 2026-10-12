import { describe, expect, it } from "vitest"

import { invoiceDepositApplied, isOutstandingInvoice } from "@/lib/portal-format"

describe("invoiceDepositApplied", () => {
  it("is the gap between the subtotal and the total due", () => {
    expect(invoiceDepositApplied({ subtotal: 300, totalDue: 250 })).toBe(50)
    expect(invoiceDepositApplied({ subtotal: 120, totalDue: 0 })).toBe(120)
  })

  it("is 0 without a deposit, for a pre-fix invoice (total = subtotal) and never negative", () => {
    expect(invoiceDepositApplied({ subtotal: 300, totalDue: 300 })).toBe(0)
    expect(invoiceDepositApplied({ subtotal: 10, totalDue: 12 })).toBe(0)
  })

  it("rounds to cents, so float noise or a sub-cent gap shows no line", () => {
    expect(invoiceDepositApplied({ subtotal: 0.3, totalDue: 0.1 })).toBe(0.2)
    expect(invoiceDepositApplied({ subtotal: 33.334, totalDue: 33.333 })).toBe(0)
  })
})

describe("isOutstandingInvoice", () => {
  it("counts an unpaid invoice with something to pay", () => {
    expect(isOutstandingInvoice({ status: "SENT", totalDue: 250 })).toBe(true)
    expect(isOutstandingInvoice({ status: "OVERDUE", totalDue: 1 })).toBe(true)
  })

  it("skips paid, void and fully deposit-covered ($0) invoices", () => {
    expect(isOutstandingInvoice({ status: "PAID", totalDue: 250 })).toBe(false)
    expect(isOutstandingInvoice({ status: "VOID", totalDue: 250 })).toBe(false)
    expect(isOutstandingInvoice({ status: "SENT", totalDue: 0 })).toBe(false)
  })
})
