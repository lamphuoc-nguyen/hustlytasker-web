import { describe, expect, it } from "vitest"

import { formatInvoiceTotal, formatVnd, isDongCurrency } from "@/lib/format-money"

describe("the dong on invoices (owner decision 2026-10-20)", () => {
  it("recognises the dong however it was written", () => {
    for (const dong of ["VND", "vnd", " ₫ ", "đ", "Đ", "VNĐ", "vnđ"]) expect(isDongCurrency(dong)).toBe(true)
    for (const other of ["USD", "$", "€", "", "  ", null, undefined, "VN"]) expect(isDongCurrency(other)).toBe(false)
  })

  it("prints a dong invoice's total as the Salary page prints dong; others as before", () => {
    expect(formatVnd(1500000)).toBe("1.500.000 đ")
    expect(formatInvoiceTotal(1500000, "VND")).toBe("1.500.000 đ")
    expect(formatInvoiceTotal(1500000, "₫")).toBe("1.500.000 đ")
    expect(formatInvoiceTotal(450, "USD")).toBe("$450")
    expect(formatInvoiceTotal(450, null)).toBe("$450")
  })
})
