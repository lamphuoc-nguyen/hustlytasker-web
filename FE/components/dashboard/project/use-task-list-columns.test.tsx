import { act, renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { ListColumn } from "./project-task-list"
import { useTaskListColumns } from "./use-task-list-columns"

const FIELDS: ListColumn[] = ["assignee", "pricing", "notes", "raw", "brolls", "collect", "submission", "references"]

describe("task columns default to visible", () => {
  it.each(["global:ws-1", "ws-1/project-2", "ws-1/project-2/folder-a"])("opens %s with every field", (scope) => {
    const { result } = renderHook(() => useTaskListColumns(scope, FIELDS))
    expect(result.current.columns).toEqual(FIELDS)
  })

  it("only hides fields explicitly toggled, preserving simultaneous changes and display order", () => {
    const { result } = renderHook(() => useTaskListColumns("global:ws-1", FIELDS))
    act(() => {
      result.current.setColumnVisible("notes", false)
      result.current.setColumnVisible("raw", false)
    })
    expect(result.current.columns).toEqual(FIELDS.filter((field) => field !== "notes" && field !== "raw"))
    act(() => result.current.setColumnVisible("notes", true))
    expect(result.current.columns).toEqual(FIELDS.filter((field) => field !== "raw"))
  })

  it("shows newly introduced fields in an already open page without overriding explicit choices", () => {
    const { result, rerender } = renderHook(({ available }) => useTaskListColumns("global:ws-1", available), {
      initialProps: { available: ["assignee", "pricing"] as ListColumn[] },
    })
    act(() => result.current.setColumnVisible("pricing", false))
    rerender({ available: FIELDS })
    expect(result.current.columns).toEqual(FIELDS.filter((field) => field !== "pricing"))
  })

  it.each(["ws-1/project-2/folder-a", "ws-1/project-3", "ws-2/project-2"])(
    "does not carry hidden columns to %s or back to the original page",
    (nextScope) => {
      const { result, rerender } = renderHook(({ scope }) => useTaskListColumns(scope, FIELDS), {
        initialProps: { scope: "ws-1/project-2" },
      })
      act(() => result.current.setColumnVisible("raw", false))
      rerender({ scope: nextScope })
      expect(result.current.columns).toEqual(FIELDS)
      rerender({ scope: "ws-1/project-2" })
      expect(result.current.columns).toEqual(FIELDS)
    }
  )
})
