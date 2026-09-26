import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import DataTableHeader from "@/components/dashboard/data-table-header"
import type { ColumnLayout, ResolvedColumn } from "@/lib/hooks/use-column-layout"

const VISIBLE: ResolvedColumn[] = [
  { id: "select", label: "", width: 44, fixed: true },
  { id: "task", label: "Task", width: 280, minWidth: 180 },
  { id: "status", label: "Status", width: 160, minWidth: 120, align: "center" },
  { id: "amount", label: "Amount", width: 120, minWidth: 90, align: "right" },
  { id: "filler", label: "", width: 0, spacer: true },
  { id: "actions", label: "", width: 56, fixed: true },
]

function makeLayout(overrides: Partial<ColumnLayout> = {}): ColumnLayout {
  return {
    visible: VISIBLE,
    hidden: [],
    gridTemplateColumns: "44px 280px 160px 120px minmax(0, 1fr) 56px",
    minTableWidth: 660,
    setWidth: vi.fn(),
    resetWidth: vi.fn(),
    moveBefore: vi.fn(),
    setHidden: vi.fn(),
    reset: vi.fn(),
    isCustomised: false,
    ...overrides,
  }
}

/** A DataTransfer good enough for the drag handlers under test. */
function dataTransfer() {
  const data = new Map<string, string>()
  return {
    setData: (type: string, value: string) => void data.set(type, value),
    getData: (type: string) => data.get(type) ?? "",
    get types() {
      return [...data.keys()]
    },
    dropEffect: "",
    effectAllowed: "",
  }
}

beforeEach(() => {
  // jsdom has no pointer capture; the resize handle calls it on every drag.
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => true)
})

describe("DataTableHeader", () => {
  it("renders a heading per data column and none for fixed furniture", () => {
    render(<DataTableHeader layout={makeLayout()} />)
    expect(screen.getByText("Task")).toBeInTheDocument()
    expect(screen.getByText("Status")).toBeInTheDocument()
    expect(screen.getByText("Amount")).toBeInTheDocument()
    // Furniture has no label, so no resize handle is offered for it either.
    expect(screen.queryByLabelText(/Resize $/)).not.toBeInTheDocument()
  })

  it("lays the header out on the layout's own grid template", () => {
    const { container } = render(<DataTableHeader layout={makeLayout()} />)
    const grid = container.firstElementChild as HTMLElement
    expect(grid.style.gridTemplateColumns).toBe("44px 280px 160px 120px minmax(0, 1fr) 56px")
  })

  it("turns a drag on the seam into a width, measured from where the drag began", () => {
    const layout = makeLayout()
    render(<DataTableHeader layout={layout} />)

    const handle = screen.getByLabelText("Resize Status")
    fireEvent.pointerDown(handle, { clientX: 500, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 560, pointerId: 1 })

    // Started at 160 wide, pointer moved +60.
    expect(layout.setWidth).toHaveBeenCalledWith("status", 220)

    fireEvent.pointerMove(handle, { clientX: 440, pointerId: 1 })
    expect(layout.setWidth).toHaveBeenLastCalledWith("status", 100)

    fireEvent.pointerUp(handle, { pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 900, pointerId: 1 })
    // Nothing further after the drag ended.
    expect(layout.setWidth).toHaveBeenCalledTimes(2)
  })

  it("resets the column when its seam is pressed twice in quick succession", () => {
    const layout = makeLayout()
    render(<DataTableHeader layout={layout} />)
    const handle = screen.getByLabelText("Resize Status")

    fireEvent.pointerDown(handle, { clientX: 500, pointerId: 1 })
    fireEvent.pointerUp(handle, { pointerId: 1 })
    fireEvent.pointerDown(handle, { clientX: 502, pointerId: 1 })

    expect(layout.resetWidth).toHaveBeenCalledWith("status")
    // The second press must not also arm a drag, or the next move would write a width straight back.
    fireEvent.pointerMove(handle, { clientX: 700, pointerId: 1 })
    expect(layout.setWidth).not.toHaveBeenCalled()
  })

  it("treats a press on a different seam as a first press, not a double-click", () => {
    const layout = makeLayout()
    render(<DataTableHeader layout={layout} />)

    fireEvent.pointerDown(screen.getByLabelText("Resize Status"), { clientX: 500, pointerId: 1 })
    fireEvent.pointerUp(screen.getByLabelText("Resize Status"), { pointerId: 1 })
    fireEvent.pointerDown(screen.getByLabelText("Resize Amount"), { clientX: 500, pointerId: 1 })

    expect(layout.resetWidth).not.toHaveBeenCalled()
  })

  it("does not reset when the second press lands somewhere else along the seam", () => {
    const layout = makeLayout()
    render(<DataTableHeader layout={layout} />)
    const handle = screen.getByLabelText("Resize Status")

    fireEvent.pointerDown(handle, { clientX: 500, pointerId: 1 })
    fireEvent.pointerUp(handle, { pointerId: 1 })
    fireEvent.pointerDown(handle, { clientX: 560, pointerId: 1 })

    expect(layout.resetWidth).not.toHaveBeenCalled()
    // It armed a fresh drag instead, measured from where it landed.
    fireEvent.pointerMove(handle, { clientX: 600, pointerId: 1 })
    expect(layout.setWidth).toHaveBeenCalledWith("status", 200)
  })

  it("does not resize when the pointer never went down on the seam", () => {
    const layout = makeLayout()
    render(<DataTableHeader layout={layout} />)
    fireEvent.pointerMove(screen.getByLabelText("Resize Status"), { clientX: 999 })
    expect(layout.setWidth).not.toHaveBeenCalled()
  })

  it("reorders on a drop, putting the dragged column where the target one was", () => {
    const layout = makeLayout()
    render(<DataTableHeader layout={layout} />)

    const amount = screen.getByText("Amount").closest("[draggable]") as HTMLElement
    const status = screen.getByText("Status").closest("[draggable]") as HTMLElement
    const transfer = dataTransfer()

    fireEvent.dragStart(amount, { dataTransfer: transfer })
    fireEvent.dragOver(status, { dataTransfer: transfer })
    fireEvent.drop(status, { dataTransfer: transfer })

    expect(layout.moveBefore).toHaveBeenCalledWith("amount", "status")
  })

  it("ignores a drop of something that isn't one of its columns", () => {
    const layout = makeLayout()
    render(<DataTableHeader layout={layout} />)
    const status = screen.getByText("Status").closest("[draggable]") as HTMLElement
    fireEvent.drop(status, { dataTransfer: dataTransfer() })
    expect(layout.moveBefore).not.toHaveBeenCalled()
  })

  it("hides a column from its own right-click menu", async () => {
    const layout = makeLayout()
    render(<DataTableHeader layout={layout} />)

    fireEvent.contextMenu(screen.getByText("Amount"))
    const hide = await screen.findByText(/Hide “Amount”/)
    fireEvent.click(hide)

    expect(layout.setHidden).toHaveBeenCalledWith("amount", true)
  })

  it("offers the hidden ones back, and says so when there are none", async () => {
    const hidden: ResolvedColumn[] = [{ id: "type", label: "Type", width: 140 }]
    const layout = makeLayout({ hidden })
    render(<DataTableHeader layout={layout} />)

    fireEvent.contextMenu(screen.getByText("Status"))
    expect(await screen.findByText("Show hidden (1)")).toBeInTheDocument()
  })

  it("offers to hide every data column, the first one included", async () => {
    const layout = makeLayout()
    render(<DataTableHeader layout={layout} />)
    fireEvent.contextMenu(screen.getByText("Task"))
    const hide = await screen.findByText(/Hide “Task”/)
    expect(hide.closest("[role='menuitem']")).not.toHaveAttribute("data-disabled")
    fireEvent.click(hide)
    expect(layout.setHidden).toHaveBeenCalledWith("task", true)
  })

  it("keeps a way back once everything is hidden: the header button's own menu", async () => {
    // Nothing visible but the furniture and the spacer — no heading left to right-click.
    const layout = makeLayout({
      visible: [VISIBLE[0], VISIBLE[VISIBLE.length - 2], VISIBLE[VISIBLE.length - 1]],
      hidden: [VISIBLE[1], VISIBLE[2], VISIBLE[3]] as ResolvedColumn[],
      isCustomised: true,
    })
    render(<DataTableHeader layout={layout} />)

    const button = screen.getByLabelText("Column options")
    fireEvent.contextMenu(button)
    expect(await screen.findByText("Show hidden (3)")).toBeInTheDocument()
    fireEvent.click(screen.getByText("Reset columns"))
    expect(layout.reset).toHaveBeenCalled()
  })

  it("greys out New column with the reason, when one is given", async () => {
    const layout = makeLayout()
    render(
      <DataTableHeader
        layout={layout}
        onAddColumn={() => undefined}
        addColumnDisabledReason="Columns belong to a project"
      />
    )
    fireEvent.contextMenu(screen.getByText("Status"))
    expect(await screen.findByText("Columns belong to a project")).toBeInTheDocument()
    expect(screen.getByText("New column…").closest("[role='menuitem']")).toHaveAttribute("data-disabled")
  })

  it("puts a + in the spacer slot, opening the same add-column menu", async () => {
    render(<DataTableHeader layout={makeLayout()} addColumnMenu={<div role="menuitem">Text</div>} />)
    const plus = screen.getByLabelText("Add a column")
    fireEvent.contextMenu(plus)
    expect(await screen.findByText("New column…")).toBeInTheDocument()
  })

  /**
   * It is a button, and a button that only answers a right-click answers nothing at all: the whole
   * point of putting it in the header was to give people who don't think to right-click a way in.
   */
  it("opens that menu on a plain left click, not only on right-click", async () => {
    const layout = makeLayout({ hidden: [{ id: "type", label: "Type", width: 140 }] })
    render(<DataTableHeader layout={layout} onAddColumn={() => undefined} />)
    fireEvent.click(screen.getByLabelText("Add a column"))
    expect(await screen.findByText("New column…")).toBeInTheDocument()
    expect(screen.getByText("Show hidden (1)")).toBeInTheDocument()
  })

  it("opens the rescue menu on a click too, when there is nothing to add", async () => {
    const layout = makeLayout({ hidden: [{ id: "type", label: "Type", width: 140 }], isCustomised: true })
    render(<DataTableHeader layout={layout} />)
    fireEvent.click(screen.getByLabelText("Column options"))
    expect(await screen.findByText("Show hidden (1)")).toBeInTheDocument()
    fireEvent.click(screen.getByText("Reset columns"))
    expect(layout.reset).toHaveBeenCalled()
  })

  it("greys New column out with its reason, reached from the + ", async () => {
    render(
      <DataTableHeader
        layout={makeLayout()}
        onAddColumn={() => undefined}
        addColumnDisabledReason="Columns belong to a project"
      />
    )
    fireEvent.contextMenu(screen.getByLabelText("Add a column"))
    expect(await screen.findByText("Columns belong to a project")).toBeInTheDocument()
    expect(screen.getByText("New column…").closest("[role='menuitem']")).toHaveAttribute("data-disabled")
  })

  it("still offers the column menu when the table has no add-column action", () => {
    render(<DataTableHeader layout={makeLayout()} />)
    expect(screen.queryByLabelText("Add a column")).not.toBeInTheDocument()
    expect(screen.getByLabelText("Column options")).toBeInTheDocument()
  })

  it("never offers to drag, resize or hide the spacer", () => {
    render(<DataTableHeader layout={makeLayout()} />)
    expect(screen.queryByLabelText("Resize ")).not.toBeInTheDocument()
    const handles = screen.getAllByRole("separator").map((s) => s.getAttribute("aria-label"))
    expect(handles).toEqual(["Resize Task", "Resize Status", "Resize Amount"])
  })

  it("leaves New column out entirely when the table has no such thing", async () => {
    render(<DataTableHeader layout={makeLayout()} />)
    fireEvent.contextMenu(screen.getByText("Status"))
    await screen.findByText(/Hide “Status”/)
    expect(screen.queryByText("New column…")).not.toBeInTheDocument()
  })

  it("only offers Reset once the layout has actually been changed", async () => {
    const untouched = makeLayout()
    const { unmount } = render(<DataTableHeader layout={untouched} />)
    fireEvent.contextMenu(screen.getByText("Status"))
    expect((await screen.findByText("Reset columns")).closest("[role='menuitem']")).toHaveAttribute("data-disabled")
    unmount()

    const customised = makeLayout({ isCustomised: true })
    render(<DataTableHeader layout={customised} />)
    fireEvent.contextMenu(screen.getByText("Status"))
    const reset = await screen.findByText("Reset columns")
    expect(reset.closest("[role='menuitem']")).not.toHaveAttribute("data-disabled")
    fireEvent.click(reset)
    expect(customised.reset).toHaveBeenCalled()
  })
})
