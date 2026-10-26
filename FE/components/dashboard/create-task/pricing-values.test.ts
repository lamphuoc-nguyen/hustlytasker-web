import { describe, expect, it } from "vitest"

import {
  DEFAULT_PRICING,
  INVALID_AMOUNT,
  isBillingCurrency,
  pricingRequest,
  readPricing,
  templateAmounts,
  wizardPricing,
  type PricingValue,
} from "@/components/dashboard/create-task/pricing-values"
import { emptyCreateTaskForm } from "@/components/dashboard/create-task/types"

const priced = (patch: Partial<PricingValue>): PricingValue => ({ ...DEFAULT_PRICING, ...patch })

describe("what a create sends for its price and pay", () => {
  it("dollars and dong send exactly what they always did: jobPriceUSD and wageVND, no new keys", () => {
    const body = pricingRequest(priced({ clientPriceText: "1,250.5", editorPayText: "750.000" }))
    expect(body).toStrictEqual({ jobPriceUSD: 1250.5, wageVND: 750000 })
    expect(JSON.stringify(body)).toBe('{"jobPriceUSD":1250.5,"wageVND":750000}')
  })

  it("leaves a 0 or blank amount out, as before", () => {
    expect(JSON.stringify(pricingRequest(DEFAULT_PRICING))).toBe("{}")
    expect(JSON.stringify(pricingRequest(priced({ clientPriceText: "0", editorPayText: "500.000" })))).toBe('{"wageVND":500000}')
  })

  it("sends the dong pay in whole dong", () => {
    expect(pricingRequest(priced({ editorPayText: "750.000,6" }))?.wageVND).toBe(750001)
    expect(pricingRequest(priced({ editorPayText: "750.000,4" }))?.wageVND).toBe(750000)
  })

  it("any other pair sends the four currency fields — 0 included — and none of the dollar/dong ones", () => {
    const eur = pricingRequest(priced({ clientCurrency: "EUR", clientPriceText: "1,250.5", editorPayText: "750.000" }))
    expect(eur).toStrictEqual({ clientCurrency: "EUR", clientPrice: 1250.5, editorCurrency: "VND", editorAmount: 750000 })
    for (const key of ["jobPriceUSD", "wageVND", "value", "exchangeRate"]) expect(eur).not.toHaveProperty(key)

    expect(pricingRequest(priced({ editorCurrency: "USD", editorPayText: "40" }))).toStrictEqual({
      clientCurrency: "USD",
      clientPrice: 0,
      editorCurrency: "USD",
      editorAmount: 40,
    })
    expect(pricingRequest(priced({ clientCurrency: "VND", clientPriceText: "2.600.000,5", editorCurrency: "AUD", editorPayText: "" })))
      .toStrictEqual({ clientCurrency: "VND", clientPrice: 2600000.5, editorCurrency: "AUD", editorAmount: 0 })
  })

  it("refuses an amount it can't read (the form shows the Pricing cell's message)", () => {
    expect(pricingRequest(priced({ clientPriceText: "12." }))).toBeNull()
    // Dong takes a decimal comma: three decimals is no amount.
    expect(pricingRequest(priced({ clientCurrency: "EUR", editorPayText: "12,345" }))).toBeNull()
    expect(readPricing(priced({ editorCurrency: "USD", editorPayText: "1.234" }))).toBeNull()
    expect(INVALID_AMOUNT).toBe("Enter a valid amount with up to two decimal places.")
  })
})

describe("price templates hold dollars and dong only", () => {
  it("gives the amounts for USD/VND, and nothing for any other pair (no conversion)", () => {
    expect(templateAmounts(priced({ clientPriceText: "120.5", editorPayText: "750.000" }))).toEqual({ usd: 120.5, wage: 750000 })
    expect(templateAmounts(priced({ clientCurrency: "EUR", clientPriceText: "120" }))).toBeNull()
    expect(templateAmounts(priced({ editorCurrency: "USD", editorPayText: "40" }))).toBeNull()
    expect(templateAmounts(priced({ clientCurrency: "VND", editorCurrency: "USD" }))).toBeNull()
    expect(templateAmounts(priced({ clientPriceText: "12." }))).toBeNull()
  })
})

describe("the pieces the drafts and the wizard use", () => {
  it("knows the server's billing currencies", () => {
    for (const code of ["VND", "USD", "AUD", "CAD", "SGD", "HKD", "NZD", "EUR", "GBP", "CNY"]) expect(isBillingCurrency(code)).toBe(true)
    for (const code of ["usd", "JPY", "", 1, null]) expect(isBillingCurrency(code)).toBe(false)
  })

  it("reads the wizard's amounts (older field names) with their currencies", () => {
    expect(wizardPricing({ ...emptyCreateTaskForm, jobPriceUsd: "100", editorRewardVnd: "40", editorCurrency: "USD" })).toEqual({
      clientCurrency: "USD",
      clientPriceText: "100",
      editorCurrency: "USD",
      editorPayText: "40",
    })
    expect(wizardPricing(emptyCreateTaskForm)).toEqual(DEFAULT_PRICING)
  })
})
