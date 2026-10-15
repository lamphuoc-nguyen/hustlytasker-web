import { describe, expect, it } from "vitest"

import { portalLists, portalPeriodName } from "@/lib/hooks/use-portal"

describe("portal snapshot lists (round B/C)", () => {
  it("reads workspaces as the request picker and periods as payroll period labels", () => {
    const lists = portalLists({
      periods: [{ id: "pp-oct", name: "October 2026", workspaceId: "ws-1" }],
      workspaces: [{ id: "ws-1", name: "Velox Production" }],
    })
    expect(lists.workspaces).toEqual([{ id: "ws-1", name: "Velox Production" }])
    expect(lists.periods).toEqual([{ id: "pp-oct", name: "October 2026", workspaceId: "ws-1" }])
  })

  it("reads an older API build (no workspaces field) the old way: its periods were the workspaces", () => {
    const lists = portalLists({ periods: [{ id: "ws-1", name: "Tháng 10/2026" }] })
    expect(lists.workspaces).toEqual([{ id: "ws-1", name: "Tháng 10/2026" }])
    expect(lists.periods).toEqual([])
  })

  it("names a task's or invoice's period, and nothing for none or an unknown one", () => {
    const periods = [{ id: "pp-oct", name: "October 2026", workspaceId: "ws-1" }]
    expect(portalPeriodName(periods, "pp-oct")).toBe("October 2026")
    expect(portalPeriodName(periods, null)).toBeNull()
    expect(portalPeriodName(periods, undefined)).toBeNull()
    expect(portalPeriodName(periods, "pp-gone")).toBeNull()
  })
})
