import { describe, expect, it } from "vitest"

import type { TaskColumnView } from "@/lib/api"
import { LIST_COLUMN_LABELS } from "@/components/dashboard/project/project-task-list"
import { RESOURCE_COLUMNS } from "@/components/dashboard/project/task-property-cell"
import {
  arrangeDetailFields,
  canEditDetail,
  customValueIsSet,
  D10_DEFAULT_COLUMNS,
  detailFields,
  detailsMeta,
  followableUrl,
  groupDetailFields,
  notesHaveText,
  RESOURCE_DETAIL_SLOTS,
  TASK_VIEW_SHOWN_FIELDS,
  type DetailsSource,
} from "./task-details-fields"

const column = (id: string, type: TaskColumnView["type"] = "TEXT", clientId = 7): TaskColumnView =>
  ({ id, clientId, name: `Column ${id}`, type, options: [], sortOrder: 0 })

const source = (overrides: Partial<DetailsSource> = {}, task: Partial<DetailsSource["task"]> = {}): DetailsSource => ({
  task: { type: "Short form", propertySet: null, resourceItems: [], fileLink: null, notesEn: null, notesVi: null, ...task },
  tags: [],
  subfolder: null,
  columns: [],
  values: new Map(),
  ...overrides,
})

const keys = (fields: { key: string }[]) => fields.map((field) => field.key)

describe("the Details field catalogue", () => {
  it("never contains a D10 default column, so the panel can't repeat one", () => {
    const all = detailFields(source({ columns: [column("a")] }))
    for (const key of D10_DEFAULT_COLUMNS) expect(keys(all)).not.toContain(key)
  })

  it("lists properties, resources, notes and custom fields in that order", () => {
    const all = detailFields(source({ columns: [column("a"), column("b", "NUMBER", 3)] }))
    expect(keys(all)).toEqual([
      "type", "tags", "subfolder", "raw", "brolls", "collect", "submission", "references", "script", "delivery", "notes",
      "custom:a", "custom:b",
    ])
  })

  it("names the D10 defaults by the list's own column ids (Task aside; Open feedback is the list's `revisions`)", () => {
    const listIds = D10_DEFAULT_COLUMNS.filter((id) => id !== "task").map((id) => (id === "openFeedback" ? "revisions" : id))
    for (const key of listIds) expect(Object.keys(LIST_COLUMN_LABELS)).toContain(key)
  })

  it("uses the same resource slots as the list's resource columns", () => {
    expect(RESOURCE_DETAIL_SLOTS).toEqual(RESOURCE_COLUMNS)
  })
})

describe("which fields have a value", () => {
  it("counts resources per slot, tags as ≥ 1, text when not blank", () => {
    const all = detailFields(source(
      { tags: [{ id: "t" }], subfolder: "Cutdowns" },
      { type: "  ", fileLink: " https://drive.example/x ", resourceItems: [{ slot: "BROLLS" }, { slot: "SCRIPT" }] },
    ))
    const valued = keys(all.filter((field) => field.hasValue))
    expect(valued).toEqual(["tags", "subfolder", "brolls", "script", "delivery"])
  })

  it("treats an emptied notes editor as no notes, and reads the legacy notes", () => {
    expect(notesHaveText("<p><br></p>")).toBe(false)
    expect(notesHaveText("<p>&nbsp;</p>")).toBe(false)
    expect(notesHaveText("<p>Use the <b>vertical</b> cut</p>")).toBe(true)
    const legacy = detailFields(source({}, { notesEn: "", notesVi: "<p>Ghi chú</p>" }))
    expect(legacy.find((field) => field.key === "notes")?.hasValue).toBe(true)
  })

  it("counts a custom value when it says something — an unticked checkbox does not", () => {
    expect(customValueIsSet({ type: "CHECKBOX" }, "false")).toBe(false)
    expect(customValueIsSet({ type: "CHECKBOX" }, "true")).toBe(true)
    expect(customValueIsSet({ type: "TEXT" }, "   ")).toBe(false)
    expect(customValueIsSet({ type: "NUMBER" }, "0")).toBe(true)
    expect(customValueIsSet({ type: "SELECT" }, null)).toBe(false)
  })
})

describe("arrangeDetailFields", () => {
  const valued = source(
    { tags: [{ id: "t" }], columns: [column("a"), column("b")], values: new Map([["a", "Blue"]]) },
    { fileLink: "https://x.example", notesEn: "<p>Hi</p>", resourceItems: [{ slot: "RAW_FOOTAGE" }] },
  )

  it("shows only valued fields, custom columns included", () => {
    const { shown, empty } = arrangeDetailFields(detailFields(valued), { canManage: false })
    expect(keys(shown)).toEqual(["type", "tags", "raw", "delivery", "notes", "custom:a"])
    expect(empty).toEqual([])
  })

  it("leaves out whatever the opener already shows", () => {
    const { shown } = arrangeDetailFields(detailFields(valued), { canManage: false, shownElsewhere: ["tags", "custom:a", "raw"] })
    expect(keys(shown)).toEqual(["type", "delivery", "notes"])
  })

  it("from the task header, leaves out the notes (the Instructions tab shows them)", () => {
    const { shown } = arrangeDetailFields(detailFields(valued), { canManage: false, shownElsewhere: TASK_VIEW_SHOWN_FIELDS })
    expect(keys(shown)).not.toContain("notes")
    expect(keys(shown)).toContain("delivery")
  })

  it("lists empty fields only for a manager, only those that belong to the task and can be filled here", () => {
    const fields = detailFields(source(
      { columns: [column("a"), column("b")] },
      { propertySet: ["TASK_TYPE", "BROLLS", "col:b"] },
    ))
    expect(arrangeDetailFields(fields, { canManage: false }).empty).toEqual([])
    const { shown, empty } = arrangeDetailFields(fields, { canManage: true })
    expect(keys(shown)).toEqual(["type"])
    // Not Tags/Raw footage/column a (outside the property set), not Sub project or Script (never fillable here).
    expect(keys(empty)).toEqual(["brolls", "delivery", "notes", "custom:b"])
  })

  it("treats a legacy null property set as every field, and an empty one as none of the optional ones", () => {
    const legacy = arrangeDetailFields(detailFields(source({}, { type: "" })), { canManage: true })
    expect(keys(legacy.empty)).toEqual(["type", "tags", "raw", "brolls", "collect", "submission", "references", "delivery", "notes"])
    const none = arrangeDetailFields(detailFields(source({}, { type: "", propertySet: [] })), { canManage: true })
    expect(keys(none.empty)).toEqual(["delivery", "notes"])
  })

  it("keeps a field where it was while the panel is open", () => {
    const before = detailFields(source({ columns: [column("a")] }, { resourceItems: [{ slot: "BROLLS" }] }))
    const first = arrangeDetailFields(before, { canManage: true })
    expect(keys(first.empty)).toContain("raw")
    // The manager fills Raw footage and empties B-rolls: neither jumps.
    const after = detailFields(source({ columns: [column("a"), column("new")] }, { resourceItems: [{ slot: "RAW_FOOTAGE" }] }))
    const second = arrangeDetailFields(after, { canManage: true }, first.placement)
    expect(keys(second.shown)).toEqual(["type", "brolls"])
    expect(keys(second.empty)).toEqual(["tags", "raw", "collect", "submission", "references", "delivery", "notes", "custom:a", "custom:new"])
    // Reopening places them afresh.
    expect(keys(arrangeDetailFields(after, { canManage: true }).shown)).toEqual(["type", "raw"])
  })

  it("drops a non-fillable field (legacy Script) once it has no value", () => {
    const first = arrangeDetailFields(detailFields(source({}, { resourceItems: [{ slot: "SCRIPT" }] })), { canManage: true })
    expect(keys(first.shown)).toContain("script")
    const second = arrangeDetailFields(detailFields(source()), { canManage: true }, first.placement)
    expect(keys(second.shown)).not.toContain("script")
  })
})

describe("canEditDetail — the list's rules", () => {
  const fields = detailFields(source({ columns: [column("a")] }))
  it("lets a board manager edit every field but Sub project", () => {
    expect(fields.filter((field) => canEditDetail(field, { canManage: true })).map((f) => f.key)).not.toContain("subfolder")
    expect(fields.filter((field) => canEditDetail(field, { canManage: true }))).toHaveLength(fields.length - 1)
  })
  it("lets everyone else only read", () => {
    expect(fields.some((field) => canEditDetail(field, { canManage: false }))).toBe(false)
  })
})

describe("helpers", () => {
  it("groups fields by section, skipping empty sections", () => {
    const groups = groupDetailFields(detailFields(source({}, { notesEn: "<p>x</p>" })).filter((field) => field.key === "notes" || field.key === "type"))
    expect(groups.map((group) => group.title)).toEqual(["Properties", "Notes"])
  })

  it("writes the meta line as Board · Brand › Project", () => {
    expect(detailsMeta({ board: "October", brand: { name: "Acme" }, project: { name: "Launch" } })).toBe("October · Acme › Launch")
    expect(detailsMeta({ board: "October", brand: { name: "Acme" }, project: null })).toBe("October · Acme")
    expect(detailsMeta({ board: null, brand: null, project: null })).toBe("")
  })

  it("only follows http(s) addresses", () => {
    expect(followableUrl("https://drive.example/folder")).toBe("https://drive.example/folder")
    expect(followableUrl("javascript:alert(1)")).toBeNull()
    expect(followableUrl("Shared drive / October")).toBeNull()
    expect(followableUrl(null)).toBeNull()
  })
})
