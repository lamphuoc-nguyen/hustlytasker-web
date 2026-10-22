import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { ALL_LIST_COLUMNS, GLOBAL_LIST_COLUMNS, type ListColumn } from "./project-task-list"
import { DEFAULT_VISIBLE_COLUMNS, GLOBAL_VIEW_DEFAULT_COLUMNS } from "./task-list-defaults"
import { useTaskListColumns } from "./use-task-list-columns"

const FIELDS: ListColumn[] = ["assignee", "pricing", "notes", "raw", "brolls", "collect", "submission", "references"]
const D10 = [...DEFAULT_VISIBLE_COLUMNS]

describe("task columns start with the owner's D10 set (decision D10)", () => {
  it.each(["global:ws-1", "ws-1/project-2", "ws-1/project-2/folder-a"])("opens %s with only the default fields", (scope) => {
    const { result } = renderHook(() => useTaskListColumns(scope, FIELDS))
    expect(result.current.columns).toEqual(["assignee", "pricing"])
  })

  it("shows a board's (and Global View's) list in D10 order: Status, Deadline, Project, Open feedback, Chat, Assignee, Manager, Pricing, Period", () => {
    const { result } = renderHook(() => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS))
    expect(result.current.columns).toEqual(D10)
  })

  it("keeps Folder and Brand in Details on a page that starts from D10", () => {
    const { result } = renderHook(() => useTaskListColumns("team:p-1", ["sourceFolder", ...GLOBAL_LIST_COLUMNS]))
    expect(result.current.columns).toEqual(D10)
    expect(result.current.columns).not.toContain("sourceFolder")
    expect(result.current.columns).not.toContain("brand")
  })

  it("CO-41: Global View's defaults show its source Folder right before Project; Brand still waits in Details", () => {
    const { result } = renderHook(() =>
      useTaskListColumns("team:p-1", ["sourceFolder", ...GLOBAL_LIST_COLUMNS], GLOBAL_VIEW_DEFAULT_COLUMNS)
    )
    expect(result.current.columns).toEqual([
      "status", "due", "sourceFolder", "project", "revisions", "chat", "assignee", "manager", "pricing", "period",
    ])
    expect(result.current.columns).not.toContain("brand")
    act(() => result.current.setColumnVisible("sourceFolder", false))
    expect(result.current.columns).toEqual(D10)
  })

  it("gives a project's own list the D10 set without Project (every row is in that project)", () => {
    const { result } = renderHook(() => useTaskListColumns("ws-1/project-2", ALL_LIST_COLUMNS))
    expect(result.current.columns).toEqual(D10.filter((column) => column !== "project"))
  })

  it("orders the brand page's catalogue (project-view.tsx builds it from ALL_LIST_COLUMNS.slice(1)) without losing or doubling a column", () => {
    const brandPage: ListColumn[] = ["chat", "project", ...ALL_LIST_COLUMNS.slice(1)]
    expect(new Set(brandPage).size).toBe(brandPage.length)
    const { result } = renderHook(() => useTaskListColumns("ws-1/brand-1", brandPage))
    expect(result.current.columns).toEqual(D10)
  })

  it("puts a field switched on after the defaults, and hides a default switched off, in one tick", () => {
    const { result } = renderHook(() => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS))
    act(() => {
      result.current.setColumnVisible("notes", true)
      result.current.setColumnVisible("chat", false)
      result.current.setColumnVisible("type", true)
    })
    expect(result.current.columns).toEqual([...D10.filter((column) => column !== "chat"), "type", "notes"])
    act(() => result.current.setColumnVisible("chat", true))
    expect(result.current.columns).toEqual([...D10, "type", "notes"])
  })

  it("lets a newly offered field follow the defaults, without overriding what the viewer switched", () => {
    const { result, rerender } = renderHook(({ available }) => useTaskListColumns("global:ws-1", available), {
      initialProps: { available: ["assignee", "pricing"] as ListColumn[] },
    })
    act(() => result.current.setColumnVisible("pricing", false))
    rerender({ available: [...FIELDS, "status", "manager"] })
    expect(result.current.columns).toEqual(["status", "assignee", "manager"])
  })

  it.each(["ws-1/project-2/folder-a", "ws-1/project-3", "ws-2/project-2"])(
    "does not carry switched fields to %s or back to the original page",
    (nextScope) => {
      const { result, rerender } = renderHook(({ scope }) => useTaskListColumns(scope, FIELDS), {
        initialProps: { scope: "ws-1/project-2" },
      })
      act(() => {
        result.current.setColumnVisible("raw", true)
        result.current.setColumnVisible("assignee", false)
      })
      expect(result.current.columns).toEqual(["pricing", "raw"])
      rerender({ scope: nextScope })
      expect(result.current.columns).toEqual(["assignee", "pricing"])
      rerender({ scope: "ws-1/project-2" })
      expect(result.current.columns).toEqual(["assignee", "pricing"])
    }
  )

  it("has no role input: every viewer of a page starts from the same set", () => {
    // The defaults come from the page's catalogue alone (D10: Owner, Supervisor and Editor alike). What each column
    // shows a viewer is still the server's masking (money, own pay), not this hook's.
    expect(useTaskListColumns.length).toBe(2)
  })
})

describe("what a person switches in Columns is remembered in this browser (BUG-S3-004)", () => {
  beforeEach(() => localStorage.clear())

  it("keeps the switches after the page is opened again", () => {
    const first = renderHook(() => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS, undefined, "owner-1"))
    act(() => {
      first.result.current.setColumnVisible("notes", true)
      first.result.current.setColumnVisible("chat", false)
    })
    expect(first.result.current.columns).toEqual([...D10.filter((column) => column !== "chat"), "notes"])
    first.unmount()

    const second = renderHook(() => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS, undefined, "owner-1"))
    expect(second.result.current.columns).toEqual([...D10.filter((column) => column !== "chat"), "notes"])
  })

  it("keeps each account's choice apart, and each page's", () => {
    const owner = renderHook(() => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS, undefined, "owner-1"))
    act(() => owner.result.current.setColumnVisible("notes", true))
    owner.unmount()

    const editor = renderHook(() => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS, undefined, "editor-1"))
    expect(editor.result.current.columns).toEqual(D10)
    editor.unmount()

    const otherPage = renderHook(() => useTaskListColumns("global:ws-2", GLOBAL_LIST_COLUMNS, undefined, "owner-1"))
    expect(otherPage.result.current.columns).toEqual(D10)
  })

  it("stores only the switches, so a field the page adds later still follows the defaults", () => {
    const first = renderHook(() => useTaskListColumns("global:ws-1", ["assignee", "pricing"], undefined, "owner-1"))
    act(() => first.result.current.setColumnVisible("pricing", false))
    first.unmount()
    expect(JSON.parse(localStorage.getItem('hustly-list-fields:owner-1:global:ws-1')!)).toEqual({ pricing: false })

    const later = renderHook(() => useTaskListColumns("global:ws-1", [...FIELDS, "status", "manager"], undefined, "owner-1"))
    expect(later.result.current.columns).toEqual(["status", "assignee", "manager"])
  })

  it("starts from the defaults when what is stored is not something it wrote", () => {
    localStorage.setItem("hustly-list-fields:owner-1:global:ws-1", "not json")
    const bad = renderHook(() => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS, undefined, "owner-1"))
    expect(bad.result.current.columns).toEqual(D10)
    bad.unmount()
    localStorage.setItem("hustly-list-fields:owner-1:global:ws-1", JSON.stringify({ chat: "no", notes: true }))
    const mixed = renderHook(() => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS, undefined, "owner-1"))
    expect(mixed.result.current.columns).toEqual([...D10, "notes"])
  })

  it("stores nothing until the signed-in person is known", () => {
    const { result, rerender } = renderHook(({ id }) => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS, undefined, id), {
      initialProps: { id: null as string | null },
    })
    act(() => result.current.setColumnVisible("notes", true))
    expect(result.current.columns).toContain("notes")
    expect(localStorage.length).toBe(0)
    rerender({ id: "owner-1" })
    expect(result.current.columns).toEqual(D10)
  })
})
