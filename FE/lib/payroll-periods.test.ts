import { describe, expect, it } from "vitest"

import type { PayrollPeriod } from "@/lib/api"
import { openPeriodsOf, periodLabel, periodStatusLabel, reportDefaultPeriodId } from "@/lib/payroll-periods"

const p = (id: string, status: PayrollPeriod["status"]) => ({ id, name: id, status }) as PayrollPeriod

describe("payroll period helpers", () => {
  it("labels a period the plan's way", () => {
    expect(periodLabel({ name: "October 2026", status: "OPEN" })).toBe("October 2026 · Open")
    expect(periodStatusLabel("LOCKED")).toBe("Locked")
    expect(periodStatusLabel("CLOSED")).toBe("Closed")
    expect(periodStatusLabel(null)).toBe("")
  })

  it("keeps the open periods in list order", () => {
    expect(openPeriodsOf([p("a", "OPEN"), p("b", "LOCKED"), p("c", "OPEN")]).map((x) => x.id)).toEqual(["a", "c"])
  })

  it("defaults a report to the newest open period, else the newest, else the whole workspace", () => {
    expect(reportDefaultPeriodId([p("a", "LOCKED"), p("b", "OPEN")])).toBe("b")
    expect(reportDefaultPeriodId([p("a", "CLOSED"), p("b", "LOCKED")])).toBe("a")
    expect(reportDefaultPeriodId([])).toBeNull()
  })
})
