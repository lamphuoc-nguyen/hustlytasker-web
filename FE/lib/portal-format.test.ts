import { describe, expect, it } from "vitest"

import { formatPortalMoney, invoiceDepositApplied, isOutstandingInvoice } from "@/lib/portal-format"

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

describe("formatPortalMoney", () => {
  it("prints the dong as the invoice PDF does, \"1.500.000 đ\", whatever symbol the invoice stored", () => {
    for (const dong of ["VND", "₫", "đ", "VNĐ"]) expect(formatPortalMoney(1500000, dong)).toBe("1.500.000 đ")
  })

  it("leaves every other currency as before", () => {
    expect(formatPortalMoney(1069.2, "USD")).toBe("$1,069.20")
    expect(formatPortalMoney(45, "$")).toBe("45.00 $")
    // QA S5 (BUG-S5-021): no currency on the invoice reads as USD, the same as the PDF and the editor's paper — it used
    // to print a bare "45.00" while the agency's own copy of that invoice said "$45.00".
    expect(formatPortalMoney(45, null)).toBe("$45.00")
    expect(formatPortalMoney(400.13, "")).toBe("$400.13")
    // Owner decision 2026-10-20: another billing currency shows its own symbol and cents, whether the code or the
    // symbol was stored; dollars as before.
    expect(formatPortalMoney(1250, "AUD")).toBe("A$1,250.00")
    expect(formatPortalMoney(980, "€")).toBe("€980.00")
    expect(formatPortalMoney(75.5, "£")).toBe("£75.50")
    expect(formatPortalMoney(1000, "SGD")).toBe("S$1,000.00")
  })
})
