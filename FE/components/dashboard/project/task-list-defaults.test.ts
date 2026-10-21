import { describe, expect, it } from "vitest"

import { D10_DEFAULT_COLUMNS } from "@/components/dashboard/task-details/task-details-fields"
import {
  ALL_LIST_COLUMNS,
  GLOBAL_LIST_COLUMNS,
  LIST_COLUMN_LABELS,
  type ListColumn,
} from "./project-task-list"
import {
  DEFAULT_VISIBLE_COLUMNS,
  GLOBAL_VIEW_DEFAULT_COLUMNS,
  LIST_LAYOUT_VISIBILITY_VERSION,
  defaultHiddenColumns,
  inDefaultOrder,
  isDefaultVisibleColumn,
} from "./task-list-defaults"

describe("D10 default columns", () => {
  it("are the owner's set, in the owner's order, with the owner's names", () => {
    expect(DEFAULT_VISIBLE_COLUMNS.map((column) => LIST_COLUMN_LABELS[column])).toEqual([
      "Status", "Deadline", "Project", "Open feedback", "Chat", "Assignee", "Manager", "Pricing", "Period",
    ])
  })

  it("agree with the Details panel's list of what it never repeats (Task aside; Open feedback is the list's `revisions`)", () => {
    const panel = D10_DEFAULT_COLUMNS.filter((key) => key !== "task").map((key) => (key === "openFeedback" ? "revisions" : key))
    expect(panel).toEqual([...DEFAULT_VISIBLE_COLUMNS])
  })

  it("bump the saved-layout visibility version to 2 (PLAN-REVIEW #8)", () => {
    expect(LIST_LAYOUT_VISIBILITY_VERSION).toBe(2)
  })

  it("tell defaults from the rest", () => {
    expect(isDefaultVisibleColumn("status")).toBe(true)
    expect(isDefaultVisibleColumn("period")).toBe(true)
    expect(isDefaultVisibleColumn("notes")).toBe(false)
    expect(isDefaultVisibleColumn("sourceFolder")).toBe(false)
    expect(defaultHiddenColumns(["notes", "status", "brand", "chat"])).toEqual(["notes", "brand"])
  })

  it("order defaults first and keep everything else in the catalogue's order, never adding or dropping one", () => {
    const given: ListColumn[] = ["notes", "chat", "type", "status", "raw", "due"]
    expect(inDefaultOrder(given)).toEqual(["status", "due", "chat", "notes", "type", "raw"])
    expect(inDefaultOrder([])).toEqual([])
    expect(inDefaultOrder(["tags", "raw"])).toEqual(["tags", "raw"])
  })
})

describe("Global View's defaults (CO-41)", () => {
  it("are D10 plus the source Folder column, right before Project", () => {
    expect(GLOBAL_VIEW_DEFAULT_COLUMNS.map((column) => LIST_COLUMN_LABELS[column])).toEqual([
      "Status", "Deadline", "Folder", "Project", "Open feedback", "Chat", "Assignee", "Manager", "Pricing", "Period",
    ])
    expect(GLOBAL_VIEW_DEFAULT_COLUMNS.filter((column) => column !== "sourceFolder")).toEqual([...DEFAULT_VISIBLE_COLUMNS])
  })

  it("start Folder visible only where a page passes them; every other page keeps D10", () => {
    expect(isDefaultVisibleColumn("sourceFolder", GLOBAL_VIEW_DEFAULT_COLUMNS)).toBe(true)
    expect(isDefaultVisibleColumn("sourceFolder")).toBe(false)
    expect(defaultHiddenColumns(["sourceFolder", "brand", "status"], GLOBAL_VIEW_DEFAULT_COLUMNS)).toEqual(["brand"])
    expect(inDefaultOrder(["brand", "project", "status", "sourceFolder"], GLOBAL_VIEW_DEFAULT_COLUMNS)).toEqual([
      "status", "sourceFolder", "project", "brand",
    ])
  })
})

describe("the list catalogues", () => {
  it("hold each column once", () => {
    expect(new Set(ALL_LIST_COLUMNS).size).toBe(ALL_LIST_COLUMNS.length)
    expect(new Set(GLOBAL_LIST_COLUMNS).size).toBe(GLOBAL_LIST_COLUMNS.length)
  })

  it("keep Chat first in a project's catalogue: the brand page slices it off (project-view.tsx)", () => {
    expect(ALL_LIST_COLUMNS[0]).toBe("chat")
    expect(ALL_LIST_COLUMNS).not.toContain("project")
  })

  it("list a folder's catalogue in D10 order, then the fields that start in Details", () => {
    expect(GLOBAL_LIST_COLUMNS.slice(0, DEFAULT_VISIBLE_COLUMNS.length)).toEqual([...DEFAULT_VISIBLE_COLUMNS])
    const every = Object.keys(LIST_COLUMN_LABELS) as ListColumn[]
    // Global View adds its own Folder column in front (workspace-global-view.tsx).
    expect([...GLOBAL_LIST_COLUMNS].sort()).toEqual(every.filter((column) => column !== "sourceFolder").sort())
  })
})
