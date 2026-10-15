import { describe, expect, it } from "vitest"

import { periodToSend } from "@/components/dashboard/create-task/period-field"
import { OCT_2026 } from "@/lib/test-fixtures/payroll-periods"

describe("periodToSend (payroll period round C)", () => {
  const loaded = { loaded: true, openPeriods: [OCT_2026] }

  it("sends nothing when nothing was picked — the server's default", () => {
    expect(periodToSend("", loaded)).toBe("")
  })

  it("sends a picked OPEN period", () => {
    expect(periodToSend("pp-oct", loaded)).toBe("pp-oct")
  })

  it("drops a pick that is no longer OPEN (or gone), so the default applies instead of a refusal", () => {
    expect(periodToSend("pp-sep", loaded)).toBe("")
    expect(periodToSend("pp-gone", { loaded: true, openPeriods: [] })).toBe("")
  })

  it("keeps the pick while the list is not read yet", () => {
    expect(periodToSend("pp-oct", { loaded: false, openPeriods: [] })).toBe("pp-oct")
  })
})
