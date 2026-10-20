import { describe, expect, it } from "vitest"

import { DONG_SYMBOL, billingCurrency, currencyCodeOf, formatInvoiceMoney, formatMoney } from "@/lib/currency"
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

describe("one dong format for the whole web app (owner decision 2026-10-20)", () => {
  it("writes the dong \"1.500.000 đ\" everywhere — never \"₫\"", () => {
    expect(formatMoney(1500000, "VND")).toBe("1.500.000 đ")
    expect(formatMoney(1500000, "vnd")).toBe(formatVnd(1500000))
    expect(formatMoney(-150000, "VND")).toBe("-150.000 đ")
    expect(formatMoney(0, "VND")).toBe("0 đ")
    expect(formatMoney(25400.6, "VND")).toBe("25.401 đ") // whole units
    expect(formatMoney(1500000, "VND")).not.toContain("₫")
    expect(DONG_SYMBOL).toBe("đ")
    expect(billingCurrency("VND").symbol).toBe("đ")
  })

  it("leaves the other currencies as they were", () => {
    expect(formatMoney(1200, "AUD")).toBe("A$1,200")
    expect(formatMoney(45.5, "EUR")).toBe("€45.50")
    expect(formatMoney(376, "USD")).toBe("$376")
  })
})

describe("an invoice in its own currency (owner decision 2026-10-20)", () => {
  it("reads the currency an invoice stores, symbol or code", () => {
    expect(currencyCodeOf("A$")).toBe("AUD")
    expect(currencyCodeOf("aud")).toBe("AUD")
    expect(currencyCodeOf("€")).toBe("EUR")
    expect(currencyCodeOf("US$")).toBe("USD")
    expect(currencyCodeOf("₫")).toBe("VND")
    expect(currencyCodeOf("RM")).toBeNull()
    expect(currencyCodeOf("  ")).toBeNull()
  })

  it("prints its symbol and cents, grouped; the dong as \"1.500.000 đ\"", () => {
    expect(formatInvoiceMoney(1250, "A$")).toBe("A$1,250.00")
    expect(formatInvoiceMoney(1250, "AUD")).toBe("A$1,250.00")
    expect(formatInvoiceMoney(980, "€")).toBe("€980.00")
    expect(formatInvoiceMoney(75.5, "GBP")).toBe("£75.50")
    expect(formatInvoiceMoney(1000, "S$")).toBe("S$1,000.00")
    expect(formatInvoiceMoney(45, "USD")).toBe("$45.00")
    expect(formatInvoiceMoney(1250, "RM")).toBe("RM1,250.00")
    expect(formatInvoiceMoney(12.5, null)).toBe("12.50")
    expect(formatInvoiceMoney(1500000, "VND")).toBe("1.500.000 đ")
  })

  it("lists a non-dollar invoice in its own currency; a dollar invoice as before", () => {
    expect(formatInvoiceTotal(1250, "A$")).toBe("A$1,250.00")
    expect(formatInvoiceTotal(980, "EUR")).toBe("€980.00")
    expect(formatInvoiceTotal(75.5, "£")).toBe("£75.50")
    expect(formatInvoiceTotal(1250, "$")).toBe("$1,250")
    expect(formatInvoiceTotal(1250, "US$")).toBe("$1,250")
  })
})
