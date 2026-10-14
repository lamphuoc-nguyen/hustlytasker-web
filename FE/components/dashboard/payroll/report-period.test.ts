import { describe, expect, it } from "vitest"

import { reportScopeFromList, reportScopeLabel } from "@/components/dashboard/payroll/report-period"
import { OCT_2026, SEP_2026 } from "@/lib/test-fixtures/payroll-periods"

const LIST = {
  loaded: true,
  reportDefaultPeriodId: "pp-oct",
  findPeriod: (id: string | null | undefined) => [OCT_2026, SEP_2026].find((p) => p.id === id),
}

describe("report period scope (round C)", () => {
  it("words a scope: a period with its status, all periods, or the whole workspace before any period", () => {
    expect(
      reportScopeLabel({ periodId: "pp-oct", periodName: "October 2026", periodStatus: "OPEN", periodDefaulted: true })
    ).toBe("October 2026 · Open")
    expect(reportScopeLabel({ periodId: null, periodName: null, periodStatus: null, periodDefaulted: false })).toBe(
      "All periods"
    )
    expect(reportScopeLabel({ periodId: null, periodName: null, periodStatus: null, periodDefaulted: true })).toBe(
      "Whole workspace (no payroll period yet)"
    )
  })

  it("works the scope out from the list: the pick, else the default rule", () => {
    expect(reportScopeFromList(null, LIST)).toEqual({
      periodId: "pp-oct",
      periodName: "October 2026",
      periodStatus: "OPEN",
      periodDefaulted: true,
    })
    expect(reportScopeFromList("pp-sep", LIST)).toMatchObject({ periodId: "pp-sep", periodDefaulted: false })
    expect(reportScopeFromList("all", LIST)).toMatchObject({ periodId: null, periodDefaulted: false })
    expect(reportScopeFromList(null, { ...LIST, reportDefaultPeriodId: null })).toMatchObject({
      periodId: null,
      periodDefaulted: true,
    })
    expect(reportScopeFromList(null, { ...LIST, loaded: false })).toBeNull()
  })
})
