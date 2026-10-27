import { describe, expect, it } from "vitest"

import { groupDong, groupDongTyped, parseAmount } from "./currency"

/**
 * QA S5 (BUG-S5-013, BUG-S5-024) — the dong fields of the whole app (an invoice line's RATE, a payroll adjustment, the
 * base of a payment) read what was typed or say they cannot. They used to strip whatever did not fit and compute on the
 * remainder, so a rate typed "1500000.5" was taken as 15.000.005 đ and "abc" as a silent 0.
 */
describe("parseAmount — dong", () => {
  it("reads a grouped or plain amount as itself", () => {
    expect(parseAmount("1.500.000", "VND")).toBe(1500000)
    expect(parseAmount("1500000", "VND")).toBe(1500000)
    expect(parseAmount("1.500.000 đ", "VND")).toBe(1500000)
    expect(parseAmount("", "VND")).toBe(0)
  })

  it("refuses what is not a dong amount instead of turning it into another number", () => {
    // The dong has no minor unit, so a dot groups and is never a decimal point.
    expect(parseAmount("1500000.5", "VND")).toBeNull()
    expect(parseAmount("1.500.0005", "VND")).toBeNull()
    expect(parseAmount("abc", "VND")).toBeNull()
    expect(parseAmount("-1", "VND")).toBeNull()
    expect(parseAmount("1e9", "VND")).toBeNull()
  })

  it("leaves the decimal currencies as they were", () => {
    expect(parseAmount("1,250.50", "USD")).toBe(1250.5)
    expect(parseAmount("", "USD")).toBe(0)
    expect(parseAmount("-5", "USD")).toBeNull()
    expect(parseAmount("1e9", "USD")).toBeNull()
    expect(parseAmount("abc", "USD")).toBeNull()
  })
})

describe("groupDongTyped — what a dong field keeps while it is typed in", () => {
  it("groups an amount", () => {
    expect(groupDongTyped("1250000")).toBe("1.250.000")
    expect(groupDongTyped("1.250.000")).toBe("1.250.000")
    expect(groupDongTyped("")).toBe("")
  })

  it("keeps anything else exactly as typed, so the field can be told it is not an amount", () => {
    expect(groupDongTyped("1500000.5")).toBe("1500000.5")
    expect(groupDongTyped("abc")).toBe("abc")
    expect(groupDongTyped("-1")).toBe("-1")
    // groupDong on its own is what rewrote them: kept for the places that start from a number.
    expect(groupDong("1500000.5")).toBe("15.000.005")
  })
})
