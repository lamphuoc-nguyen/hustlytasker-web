import { describe, expect, it } from "vitest"

import type { ExchangeRates } from "@/lib/api"
import {
  displayAmount,
  groupPricingAmount,
  payVnd,
  quoteVnd,
  rateParts,
  readPricingAmount,
} from "@/lib/pricing-amount"

/** VND per unit, as GET /api/v1/exchange-rates answers (VND = 1). */
function ratesOf(vnd: Record<string, number>): ExchangeRates {
  return {
    rates: Object.entries(vnd).map(([code, value]) => ({ code, name: code, symbol: code, vnd: value })),
    asOf: "2026-10-26T00:00:00Z",
    live: true,
  }
}

const RATES = ratesOf({ VND: 1, USD: 26000, AUD: 17000, EUR: 28000 })

describe("the amount field, shared by the Pricing cell and the create forms", () => {
  it("groups dong with dots and a decimal comma, every other currency with commas and a decimal dot", () => {
    expect(groupPricingAmount("1500000", "VND")).toBe("1.500.000")
    expect(groupPricingAmount("1500000,5", "VND")).toBe("1.500.000,5")
    expect(groupPricingAmount("1.500.000,567", "VND")).toBe("1.500.000,56")
    expect(groupPricingAmount("1250.5", "USD")).toBe("1,250.5")
    expect(groupPricingAmount("1,250.555", "EUR")).toBe("1,250.55")
    expect(groupPricingAmount("A$ 12abc", "AUD")).toBe("12")
  })

  it("reads a grouped amount back: blank is 0, more than two decimals or a dangling separator is null", () => {
    expect(readPricingAmount("1.500.000,5", "VND")).toBe(1500000.5)
    expect(readPricingAmount("750.000", "VND")).toBe(750000)
    expect(readPricingAmount("1,250.5", "USD")).toBe(1250.5)
    expect(readPricingAmount("", "AUD")).toBe(0)
    expect(readPricingAmount("12.", "USD")).toBeNull()
    expect(readPricingAmount("12.345", "EUR")).toBeNull()
  })

  it("writes an amount the way its currency is written, and nothing for 0 or NaN", () => {
    expect(displayAmount(1500000.5, "VND")).toBe("1.500.000,5")
    expect(displayAmount(750000, "VND")).toBe("750.000")
    expect(displayAmount(1250.5, "USD")).toBe("1,250.5")
    expect(displayAmount(120, "EUR")).toBe("120")
    expect(displayAmount(0, "USD")).toBe("")
    expect(displayAmount(NaN, "VND")).toBe("")
  })

  it("keeps the number when the currency changes: what the field shows reads back as the same amount", () => {
    for (const [amount, from, to] of [[1250.5, "USD", "VND"], [1500000.25, "VND", "EUR"], [40, "AUD", "VND"]] as const) {
      const shown = displayAmount(amount, from)
      expect(readPricingAmount(displayAmount(readPricingAmount(shown, from) ?? NaN, to), to)).toBe(amount)
    }
  })
})

describe("what a new price and pay come to in dong — the server's arithmetic", () => {
  it("converts a client price through US cents, as jobPriceUSD is stored", () => {
    // 100 AUD × 17.000 / 26.000 = 65,38 USD (2 dp) → × 26.000
    expect(quoteVnd(100, "AUD", RATES)).toBe(65.38 * 26000)
    // A dong price goes through dollars too: 2.600.000 / 26.000 = 100 USD
    expect(quoteVnd(2600000, "VND", RATES)).toBe(2600000)
    expect(quoteVnd(120.5, "USD", RATES)).toBe(120.5 * 26000)
    expect(quoteVnd(0, "EUR", RATES)).toBe(0)
  })

  it("converts a pay to whole dong; a dong pay needs no rate", () => {
    expect(payVnd(40, "USD", RATES)).toBe(1040000)
    expect(payVnd(1.55, "AUD", RATES)).toBe(26350)
    expect(payVnd(750000, "VND", RATES)).toBe(750000)
    expect(payVnd(750000, "VND", null)).toBe(750000)
  })

  it("is null while a rate it needs is missing", () => {
    const noAud = ratesOf({ VND: 1, USD: 26000 })
    expect(quoteVnd(100, "AUD", noAud)).toBeNull()
    expect(quoteVnd(100, "AUD", ratesOf({ VND: 1, AUD: 17000 }))).toBeNull()
    expect(quoteVnd(100, "USD", null)).toBeNull()
    expect(payVnd(10, "AUD", noAud)).toBeNull()
    expect(payVnd(10, "USD", null)).toBeNull()
  })

  it("lists today's rate of each currency in play, once and without dong — or null while one is missing", () => {
    expect(rateParts(RATES, ["USD", "VND", "USD"])).toEqual(["1 USD = 26.000 đ"])
    expect(rateParts(RATES, ["EUR", "AUD", "USD"])).toEqual(["1 EUR = 28.000 đ", "1 AUD = 17.000 đ", "1 USD = 26.000 đ"])
    expect(rateParts(RATES, ["VND", "VND", "USD"])).toEqual(["1 USD = 26.000 đ"])
    expect(rateParts(ratesOf({ VND: 1, USD: 26000 }), ["AUD", "VND", "USD"])).toBeNull()
    expect(rateParts(null, ["USD"])).toBeNull()
  })
})
