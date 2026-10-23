import { describe, expect, it } from "vitest"

import { EMPTY_TASK_FILTERS, NO_PERIOD, UNASSIGNED, type TaskFilters } from "@/components/dashboard/project/task-filter-popover"
import type { TaskKind } from "@/lib/api"
import { countLabel, matchesGlobalOnlyFilters, withoutPeopleFilter } from "@/lib/global-view-filters"

const row = (assigneeId: string | null, kind: TaskKind = "MEDIA", payrollPeriodId: string | null = null) =>
  ({ assigneeId, kind, payrollPeriodId })
const filters = (changes: Partial<TaskFilters>): TaskFilters => ({ ...EMPTY_TASK_FILTERS, ...changes })

describe("matchesGlobalOnlyFilters (the server-side half of the filters, applied by Global View)", () => {
  it("matches everything when no assignee, kind or period is chosen", () => {
    expect(matchesGlobalOnlyFilters(row("ed"), EMPTY_TASK_FILTERS)).toBe(true)
    expect(matchesGlobalOnlyFilters(row(null, "DOCUMENT", "p1"), EMPTY_TASK_FILTERS)).toBe(true)
  })

  it("keeps only the ticked assignees", () => {
    const f = filters({ assignees: new Set(["ed", "amy"]) })
    expect(matchesGlobalOnlyFilters(row("ed"), f)).toBe(true)
    expect(matchesGlobalOnlyFilters(row("amy"), f)).toBe(true)
    expect(matchesGlobalOnlyFilters(row("bob"), f)).toBe(false)
    expect(matchesGlobalOnlyFilters(row(null), f)).toBe(false)
  })

  it("reads UNASSIGNED as 'nobody holds it', alone or next to people (TaskRepository VX-D27)", () => {
    expect(matchesGlobalOnlyFilters(row(null), filters({ assignees: new Set([UNASSIGNED]) }))).toBe(true)
    expect(matchesGlobalOnlyFilters(row("ed"), filters({ assignees: new Set([UNASSIGNED]) }))).toBe(false)
    const either = filters({ assignees: new Set([UNASSIGNED, "ed"]) })
    expect(matchesGlobalOnlyFilters(row(null), either)).toBe(true)
    expect(matchesGlobalOnlyFilters(row("ed"), either)).toBe(true)
    expect(matchesGlobalOnlyFilters(row("bob"), either)).toBe(false)
  })

  it("keeps only the ticked task kinds", () => {
    const f = filters({ kinds: new Set<TaskKind>(["DOCUMENT", "PARENT"]) })
    expect(matchesGlobalOnlyFilters(row("ed", "DOCUMENT"), f)).toBe(true)
    expect(matchesGlobalOnlyFilters(row("ed", "PARENT"), f)).toBe(true)
    expect(matchesGlobalOnlyFilters(row("ed", "MEDIA"), f)).toBe(false)
  })

  it("needs every chosen question to match (assignee AND kind)", () => {
    const f = filters({ assignees: new Set(["ed"]), kinds: new Set<TaskKind>(["MEDIA"]) })
    expect(matchesGlobalOnlyFilters(row("ed", "MEDIA"), f)).toBe(true)
    expect(matchesGlobalOnlyFilters(row("ed", "DOCUMENT"), f)).toBe(false)
    expect(matchesGlobalOnlyFilters(row("amy", "MEDIA"), f)).toBe(false)
  })

  it("narrows to one payroll period, or to tasks without one", () => {
    expect(matchesGlobalOnlyFilters(row("ed", "MEDIA", "p1"), filters({ period: "p1" }))).toBe(true)
    expect(matchesGlobalOnlyFilters(row("ed", "MEDIA", "p2"), filters({ period: "p1" }))).toBe(false)
    expect(matchesGlobalOnlyFilters(row("ed", "MEDIA", null), filters({ period: "p1" }))).toBe(false)
    expect(matchesGlobalOnlyFilters(row("ed", "MEDIA", null), filters({ period: NO_PERIOD }))).toBe(true)
    expect(matchesGlobalOnlyFilters(row("ed", "MEDIA", "p1"), filters({ period: NO_PERIOD }))).toBe(false)
  })
})

describe("withoutPeopleFilter", () => {
  it("drops a people choice and keeps the rest", () => {
    const f = filters({ assignees: new Set(["ed"]), kinds: new Set<TaskKind>(["MEDIA"]) })
    const next = withoutPeopleFilter(f)
    expect(next.assignees.size).toBe(0)
    expect(next.kinds).toBe(f.kinds)
  })

  it("returns the same object when no person is chosen", () => {
    expect(withoutPeopleFilter(EMPTY_TASK_FILTERS)).toBe(EMPTY_TASK_FILTERS)
  })
})

describe("countLabel", () => {
  it("uses the singular for exactly one and the plural otherwise", () => {
    expect(countLabel(1, "board")).toBe("1 board")
    expect(countLabel(2, "board")).toBe("2 boards")
    expect(countLabel(0, "task")).toBe("0 tasks")
    expect(countLabel(1, "task")).toBe("1 task")
  })
})
