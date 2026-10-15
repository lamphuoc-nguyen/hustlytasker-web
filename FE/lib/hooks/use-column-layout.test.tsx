import { beforeEach, describe, expect, it } from "vitest"
import { act, render, renderHook } from "@testing-library/react"

import { useColumnLayout, type ColumnLayout, type ColumnSpec } from "@/lib/hooks/use-column-layout"

const SPECS: ColumnSpec[] = [
  { id: "select", label: "", width: 44, fixed: true },
  { id: "task", label: "Task", width: 280, minWidth: 180 },
  { id: "status", label: "Status", width: 160, minWidth: 120, align: "center" },
  { id: "amount", label: "Amount", width: 120, minWidth: 90, align: "right" },
  { id: "filler", label: "", width: 0, spacer: true },
  { id: "actions", label: "", width: 56, fixed: true },
]

const KEY = "test-columns"

/** Renders the hook and hands back a live handle to it. */
function mount(specs: ColumnSpec[] = SPECS) {
  const handle = { current: null as ColumnLayout | null }
  function Probe() {
    handle.current = useColumnLayout(KEY, specs)
    return null
  }
  render(<Probe />)
  return handle as { current: ColumnLayout }
}

const ids = (layout: ColumnLayout) => layout.visible.map((c) => c.id)
const widthOf = (layout: ColumnLayout, id: string) => layout.visible.find((c) => c.id === id)?.width

describe("useColumnLayout", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it("shows previously hidden columns under a new visibility policy while preserving widths and order", () => {
    localStorage.setItem(KEY, JSON.stringify({
      hidden: ["amount"], order: ["amount", "status", "task"], widths: { amount: 220 },
    }))
    const { result } = renderHook(() => useColumnLayout(KEY, SPECS, 1))
    expect(result.current.hidden).toEqual([])
    expect(ids(result.current)).toEqual(["select", "amount", "status", "task", "filler", "actions"])
    expect(widthOf(result.current, "amount")).toBe(220)
    // A resize must not write the obsolete hidden list back into the current policy.
    act(() => result.current.setWidth("status", 240))
    expect(result.current.hidden).toEqual([])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ hidden: [], visibilityVersion: 1 })
  })

  it("remembers an explicit hide made after the visibility policy update", () => {
    localStorage.setItem(KEY, JSON.stringify({ hidden: ["amount"], widths: { amount: 220 } }))
    const { result, unmount } = renderHook(() => useColumnLayout(KEY, SPECS, 1))
    act(() => result.current.setHidden("status", true))
    expect(result.current.hidden.map((column) => column.id)).toEqual(["status"])
    expect(widthOf(result.current, "amount")).toBe(220)
    unmount()
    const reloaded = renderHook(() => useColumnLayout(KEY, SPECS, 1))
    expect(reloaded.result.current.hidden.map((column) => column.id)).toEqual(["status"])
    act(() => reloaded.result.current.reset())
    expect(reloaded.result.current.hidden).toEqual([])
  })

  it("starts in the factory order at the factory widths", () => {
    const layout = mount()
    expect(ids(layout.current)).toEqual(["select", "task", "status", "amount", "filler", "actions"])
    expect(layout.current.isCustomised).toBe(false)
    expect(layout.current.hidden).toEqual([])
  })

  it("gives every column an exact width and parks the slack in the spacer at the end", () => {
    const layout = mount()
    expect(layout.current.gridTemplateColumns).toBe("44px 280px 160px 120px minmax(0, 1fr) 56px")
  })

  /**
   * The bug this guards. While a *data* column absorbed the slack, growing a column downstream of it
   * took those pixels from it: the row shifted left, the seam under the cursor never moved, and the
   * column appeared to grow backwards. Only the dragged column may change width.
   */
  it("changes only the column being dragged, so the seam follows the cursor", () => {
    const layout = mount()
    const before = Object.fromEntries(layout.current.visible.map((c) => [c.id, c.width]))

    act(() => layout.current.setWidth("status", 240))

    const after = Object.fromEntries(layout.current.visible.map((c) => [c.id, c.width]))
    expect(after.status).toBe(240)
    for (const id of ["select", "task", "amount", "filler", "actions"]) {
      expect(after[id]).toBe(before[id])
    }
  })

  it("reorders, and leaves the furniture and the spacer where they are", () => {
    const layout = mount()
    act(() => layout.current.moveBefore("amount", "task"))
    expect(ids(layout.current)).toEqual(["select", "amount", "task", "status", "filler", "actions"])
  })

  it("resizes, and refuses to go under a column's floor", () => {
    const layout = mount()
    act(() => layout.current.setWidth("status", 240))
    expect(widthOf(layout.current, "status")).toBe(240)

    act(() => layout.current.setWidth("status", 10))
    expect(widthOf(layout.current, "status")).toBe(120) // its minWidth
  })

  it("puts a dragged column back to its shipped width, and leaves the others alone", () => {
    const layout = mount()
    act(() => {
      layout.current.setWidth("status", 300)
      layout.current.setWidth("amount", 90)
    })

    act(() => layout.current.resetWidth("status"))
    expect(widthOf(layout.current, "status")).toBe(160)
    expect(widthOf(layout.current, "amount")).toBe(90) // the other drag survives

    // With no dragged width left anywhere, the layout is the factory one again.
    act(() => layout.current.resetWidth("amount"))
    expect(layout.current.isCustomised).toBe(false)
  })

  it("shrugs at a reset for a column that was never dragged", () => {
    const layout = mount()
    act(() => layout.current.resetWidth("status"))
    expect(widthOf(layout.current, "status")).toBe(160)
    expect(layout.current.isCustomised).toBe(false)
  })

  it("keeps the rest of the layout when a width is reset", () => {
    const layout = mount()
    act(() => {
      layout.current.setWidth("status", 300)
      layout.current.setHidden("amount", true)
    })
    act(() => layout.current.resetWidth("status"))
    expect(layout.current.hidden.map((c) => c.id)).toEqual(["amount"])
    expect(layout.current.isCustomised).toBe(true)
  })

  it("will not resize fixed furniture or the spacer", () => {
    const layout = mount()
    act(() => {
      layout.current.setWidth("select", 400)
      layout.current.setWidth("filler", 400)
    })
    expect(widthOf(layout.current, "select")).toBe(44)
    expect(layout.current.gridTemplateColumns).toContain("minmax(0, 1fr)")
  })

  it("hides a column out of the grid and into the hidden list, and brings it back", () => {
    const layout = mount()
    act(() => layout.current.setHidden("amount", true))
    expect(ids(layout.current)).toEqual(["select", "task", "status", "filler", "actions"])
    expect(layout.current.hidden.map((c) => c.id)).toEqual(["amount"])
    expect(layout.current.gridTemplateColumns).toBe("44px 280px 160px minmax(0, 1fr) 56px")

    act(() => layout.current.setHidden("amount", false))
    expect(ids(layout.current)).toContain("amount")
  })

  it("refuses to hide the fixed furniture or the spacer", () => {
    const layout = mount()
    act(() => {
      layout.current.setHidden("select", true)
      layout.current.setHidden("filler", true)
    })
    expect(ids(layout.current)).toEqual(["select", "task", "status", "amount", "filler", "actions"])
  })

  /**
   * No column is privileged: the header's own menu button is always there to bring them back, so
   * there is no arrangement a viewer can hide themselves into and not get out of.
   */
  it("lets every data column be hidden, the first one included", () => {
    const layout = mount()
    act(() => {
      layout.current.setHidden("task", true)
      layout.current.setHidden("status", true)
      layout.current.setHidden("amount", true)
    })
    expect(ids(layout.current)).toEqual(["select", "filler", "actions"])
    expect(layout.current.hidden.map((c) => c.id)).toEqual(["task", "status", "amount"])

    act(() => layout.current.setHidden("task", false))
    expect(ids(layout.current)).toEqual(["select", "task", "filler", "actions"])
  })

  it("resets back to the factory layout", () => {
    const layout = mount()
    act(() => {
      layout.current.setWidth("status", 300)
      layout.current.setHidden("amount", true)
      layout.current.moveBefore("status", "task")
    })
    expect(layout.current.isCustomised).toBe(true)

    act(() => layout.current.reset())
    expect(layout.current.isCustomised).toBe(false)
    expect(ids(layout.current)).toEqual(["select", "task", "status", "amount", "filler", "actions"])
    expect(widthOf(layout.current, "status")).toBe(160)
  })

  it("survives a stored layout naming columns this build no longer has", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ order: ["gone", "amount", "status"], widths: { gone: 999, status: 200 }, hidden: ["missing"] })
    )
    const layout = mount()
    expect(ids(layout.current)).toEqual(["select", "amount", "status", "task", "filler", "actions"])
    expect(widthOf(layout.current, "status")).toBe(200)
  })

  it("ignores a stored value that isn't a layout at all", () => {
    localStorage.setItem(KEY, "not json {{{")
    const layout = mount()
    expect(ids(layout.current)).toEqual(["select", "task", "status", "amount", "filler", "actions"])
  })

  it("appends a column added by a later build rather than dropping it", () => {
    localStorage.setItem(KEY, JSON.stringify({ order: ["status", "task", "amount"] }))
    // Added where a developer would add it: among the data columns, before the spacer.
    const withNew: ColumnSpec[] = [
      ...SPECS.slice(0, -2),
      { id: "owner", label: "Owner", width: 140 },
      ...SPECS.slice(-2),
    ]
    const layout = mount(withNew)
    expect(ids(layout.current)).toEqual(["select", "status", "task", "amount", "owner", "filler", "actions"])
  })

  it("keeps fixed furniture at its own index, not merely at the ends", () => {
    const withMiddleFixed: ColumnSpec[] = [
      { id: "select", label: "", width: 44, fixed: true },
      { id: "task", label: "Task", width: 280 },
      { id: "divider", label: "", width: 8, fixed: true },
      { id: "status", label: "Status", width: 160 },
      { id: "amount", label: "Amount", width: 120 },
      { id: "actions", label: "", width: 56, fixed: true },
    ]
    const layout = mount(withMiddleFixed)
    act(() => layout.current.moveBefore("amount", "task"))
    expect(ids(layout.current)).toEqual(["select", "amount", "divider", "task", "status", "actions"])
  })

  it("reports the narrowest the table can get, counting the spacer as nothing", () => {
    const layout = mount()
    expect(layout.current.minTableWidth).toBe(44 + 280 + 160 + 120 + 56)
  })
})
