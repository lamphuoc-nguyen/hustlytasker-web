import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import {
  createInvoice,
  getBillingProfiles,
  getCurrentUser,
  getUnbilledTasks,
  listPayrollPeriods,
  previewInvoice,
} from "@/lib/api"
import type { CreateInvoiceRequest, UnbilledTaskResponse } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, okResponse } from "@/lib/test-fixtures/payroll-periods"
import { CLIENT, PROFILE, createdInvoice, fakePreview, ok, task } from "@/lib/test-fixtures/invoice-editor"
import { toast } from "@/components/ui/toast"

import { COPY } from "./invoice-copy"
import { InvoiceEditorDialog } from "./invoice-editor-dialog"

/**
 * The invoice editor's direct-manipulation paths (UX-SPEC §7.5, §6.2, §13, §14, §15.4): dragging lines with the mouse
 * and the keyboard, the date popovers, the layered Esc, the phone layout and its back gesture, loading and blocked
 * states, zoom, redo, and the success toast.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getUnbilledTasks: vi.fn(),
    getBillingProfiles: vi.fn(),
    previewInvoice: vi.fn(),
    previewInvoicePdf: vi.fn(),
    createInvoice: vi.fn(),
    listPayrollPeriods: vi.fn(),
    getCurrentUser: vi.fn(),
  }
})

const TASKS: UnbilledTaskResponse[] = [
  task(),
  task({ id: "t-2", title: "Teaser cut", jobPriceUSD: 150, clientId: 8 }),
  task({ id: "t-3", title: "Colour grade", jobPriceUSD: 80 }),
]

beforeEach(() => {
  localStorage.clear()
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(emptyPeriodList()))
  vi.mocked(getUnbilledTasks).mockReset().mockResolvedValue(ok(TASKS))
  vi.mocked(getBillingProfiles).mockReset().mockResolvedValue(ok([PROFILE]))
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(ok({ id: "u-1" } as never))
  vi.mocked(previewInvoice).mockReset().mockImplementation(async (_ws, body) => ok(fakePreview(body)))
  vi.mocked(createInvoice).mockReset().mockImplementation(async (_ws, body) => ok(createdInvoice(body)))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function open(props: Partial<Parameters<typeof InvoiceEditorDialog>[0]> = {}) {
  const onOpenChange = vi.fn()
  const onCreated = vi.fn()
  const view = render(
    <InvoiceEditorDialog
      open
      onOpenChange={onOpenChange}
      client={CLIENT}
      workspaceId="ws-1"
      onCreated={onCreated}
      {...props}
    />,
  )
  return { onOpenChange, onCreated, ...view }
}

const field = (name: string | RegExp) => screen.getByRole("textbox", { name }) as HTMLInputElement
const primary = () => screen.getByRole("button", { name: /^(Create invoice|Create & send|Creating)/ })
const descriptions = () =>
  [...document.querySelectorAll<HTMLTextAreaElement>('[data-field$=".description"]')].map((el) => el.value)
const lastCreateBody = () => vi.mocked(createInvoice).mock.lastCall?.[1] as CreateInvoiceRequest

async function ready() {
  await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })
  await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
}

function edit(name: string | RegExp, value: string) {
  const el = field(name)
  act(() => el.focus())
  fireEvent.change(el, { target: { value } })
  act(() => el.blur())
}

/**
 * jsdom lays nothing out: give each line row a 40 px slot (and everything else an empty box) so dnd-kit can measure
 * where a dragged line is and which line it is over.
 */
function layOutRows() {
  const rect = (top: number, height: number) =>
    ({ x: 0, y: top, top, left: 0, width: 600, height, right: 600, bottom: top + height, toJSON: () => ({}) }) as DOMRect
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const rows = [...document.querySelectorAll("[data-line]")]
    const index = rows.indexOf(this)
    if (index >= 0) return rect(100 + index * 40, 40)
    const row = this.closest("[data-line]")
    if (row) return rect(100 + rows.indexOf(row) * 40 + 10, 20)
    return rect(0, 0)
  })
}

describe("Reorder — mouse and keyboard (UX-SPEC §7.5)", () => {
  it("drags a line by its handle to another place", async () => {
    open()
    await ready()
    layOutRows()
    const handle = screen.getByRole("button", { name: /^Reorder line 1: Launch video/ })
    // Pointer down on the handle, past the 4 px activation distance, then down over line 3 and release.
    fireEvent.pointerDown(handle, { isPrimary: true, button: 0, clientX: 20, clientY: 120 })
    fireEvent.pointerMove(document.body, { isPrimary: true, clientX: 20, clientY: 130 })
    fireEvent.pointerMove(document.body, { isPrimary: true, clientX: 20, clientY: 205 })
    fireEvent.pointerUp(document.body, { isPrimary: true, clientX: 20, clientY: 205 })
    await waitFor(() => expect(descriptions()).toEqual(["Teaser cut", "Colour grade", "Launch video"]))
    // One history step: Undo puts it back. (dnd-kit swallows clicks for 50 ms after a drop, as a real drag's click.)
    await act(() => new Promise((resolve) => setTimeout(resolve, 80)))
    fireEvent.click(screen.getByRole("button", { name: COPY.undo }))
    await waitFor(() => expect(descriptions()).toEqual(["Launch video", "Teaser cut", "Colour grade"]))
  })

  it("picks a line up with Space, moves it with the arrows and drops it with Space", async () => {
    open()
    await ready()
    layOutRows()
    const handle = screen.getByRole("button", { name: /^Reorder line 1: Launch video/ })
    act(() => handle.focus())
    fireEvent.keyDown(handle, { code: "Space", key: " " })
    // Picked up (dnd-kit then announces the line over its own place).
    await waitFor(() => expect(document.body).toHaveTextContent(COPY.A02(1, 1, 3)))
    fireEvent.keyDown(handle, { code: "ArrowDown", key: "ArrowDown" })
    await waitFor(() => expect(document.body).toHaveTextContent(COPY.A02(1, 2, 3)))
    fireEvent.keyDown(handle, { code: "Space", key: " " })
    await waitFor(() => expect(descriptions()).toEqual(["Teaser cut", "Launch video", "Colour grade"]))
  })

  it("Esc while dragging puts the line back and doesn't close the editor", async () => {
    const { onOpenChange } = open()
    await ready()
    layOutRows()
    const handle = screen.getByRole("button", { name: /^Reorder line 1: Launch video/ })
    act(() => handle.focus())
    fireEvent.keyDown(handle, { code: "Space", key: " " })
    await waitFor(() => expect(document.body).toHaveTextContent(COPY.A02(1, 1, 3)))
    fireEvent.keyDown(handle, { code: "ArrowDown", key: "ArrowDown" })
    await waitFor(() => expect(document.body).toHaveTextContent(COPY.A02(1, 2, 3)))
    fireEvent.keyDown(handle, { code: "Escape", key: "Escape" })
    await waitFor(() => expect(document.body).toHaveTextContent(/Move cancelled/))
    expect(descriptions()).toEqual(["Launch video", "Teaser cut", "Colour grade"])
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })
})

describe("Dates on the paper (UX-SPEC §6.2)", () => {
  beforeEach(() => {
    // Only the clock is fixed (timers stay real): the paper opens on 19/10/2026.
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date(2026, 9, 19, 10, 0, 0))
  })

  const day = (d: number) =>
    document.querySelector<HTMLButtonElement>(`[data-day="${new Date(2026, 9, d).toLocaleDateString()}"]`)

  it("edits the issue date and a custom due date, flags a due date before the issue date, and sends both", async () => {
    open()
    await ready()
    // Custom due date: 25/10/2026.
    fireEvent.click(screen.getByRole("button", { name: "Due date: On Receipt. Change" }))
    fireEvent.click(await screen.findByRole("radio", { name: /Custom date/ }))
    await waitFor(() => expect(day(25)).not.toBeNull())
    fireEvent.click(day(25)!)
    fireEvent.click(screen.getByRole("button", { name: COPY.done }))
    expect(await screen.findByRole("button", { name: "Due date: 25/10/2026. Change" })).toBeInTheDocument()

    // Issue date moved after it: 28/10/2026.
    fireEvent.click(screen.getByRole("button", { name: "Issue date: 19/10/2026. Change" }))
    await waitFor(() => expect(day(28)).not.toBeNull())
    fireEvent.click(day(28)!)
    expect(await screen.findByText(COPY.V15)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Due date: 25/10/2026. Change" })).toHaveAttribute("aria-invalid", "true")
    expect(primary()).toHaveAttribute("aria-disabled", "true")

    // Net 7 from the new issue date fixes it.
    fireEvent.click(screen.getByRole("button", { name: "Due date: 25/10/2026. Change" }))
    fireEvent.click(await screen.findByRole("radio", { name: /Net 7/ }))
    fireEvent.click(screen.getByRole("button", { name: COPY.done }))
    await waitFor(() => expect(screen.queryByText(COPY.V15)).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
    fireEvent.click(primary())
    await waitFor(() => expect(createInvoice).toHaveBeenCalled(), { timeout: 4000 })
    expect(lastCreateBody()).toMatchObject({ issueDate: "2026-10-28T00:00:00", dueDate: "2026-11-04T00:00:00" })
  })

  it("a discount amount above the subtotal is flagged and blocks Create", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /^Discount: \+ Add discount/ }))
    fireEvent.click(await screen.findByRole("button", { name: COPY.amount }))
    fireEvent.change(screen.getByRole("textbox", { name: `${COPY.discount} (${COPY.amount})` }), {
      target: { value: "9999" },
    })
    fireEvent.click(screen.getByRole("button", { name: COPY.done }))
    expect((await screen.findAllByText(COPY.V09("$530.00"))).length).toBeGreaterThan(0)
    expect(screen.getByText(COPY.B04(1))).toBeInTheDocument()
    fireEvent.click(primary())
    expect(createInvoice).not.toHaveBeenCalled()
    // The popover's edit is one step: Undo removes the discount, and with it the reason Create was blocked.
    fireEvent.click(screen.getByRole("button", { name: COPY.undo }))
    expect(await screen.findByRole("button", { name: /^Discount: \+ Add discount/ })).toBeInTheDocument()
    await waitFor(() => expect(document.getElementById("invoice-editor-blocker")).toBeNull(), { timeout: 4000 })
  })
})

describe("Esc, in layers (UX-SPEC §14)", () => {
  it("goes back from Preview to Edit, then closes at once when nothing changed", async () => {
    const { onOpenChange } = open()
    await ready()
    fireEvent.click(screen.getByRole("radio", { name: COPY.modePreview }))
    await screen.findByRole("region", { name: COPY.aPaperPreview("Northwind") })
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })
    expect(await screen.findByRole("region", { name: COPY.aPaperEdit })).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("asks first when there are changes", async () => {
    const { onOpenChange } = open()
    await ready()
    edit("Notes", "Changed")
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })
    expect(await screen.findByText(COPY.C01)).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })
})

describe("Loading, blocked Create and its reasons (UX-SPEC §11.3, §16)", () => {
  it("says it is loading and never creates while the tasks are on their way", async () => {
    vi.mocked(getUnbilledTasks).mockReturnValue(new Promise(() => {}))
    open()
    expect(await screen.findByText(COPY.B01, { selector: "#invoice-editor-blocker" })).toBeInTheDocument()
    expect(primary()).toHaveAttribute("aria-disabled", "true")
    expect(primary()).toHaveAttribute("aria-describedby", "invoice-editor-blocker")
    fireEvent.click(primary())
    expect(createInvoice).not.toHaveBeenCalled()
    expect(previewInvoice).not.toHaveBeenCalled()
  })

  it("doesn't flag a just-added line before the user leaves it, but Create does", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Add line" }))
    const description = await screen.findByRole("textbox", { name: "Line 4 description" })
    await waitFor(() => expect(description).toHaveFocus())
    expect(screen.queryByText(COPY.V02)).not.toBeInTheDocument()
    expect(description).not.toHaveAttribute("aria-invalid")
    expect(screen.getByText(COPY.B08(4))).toBeInTheDocument()
    expect(primary()).toHaveAttribute("aria-disabled", "true")
    // Create shows the problem and goes to it.
    act(() => primary().focus())
    fireEvent.click(primary())
    expect(await screen.findByText(COPY.V02)).toBeInTheDocument()
    await waitFor(() => expect(field("Line 4 description")).toHaveFocus())
    expect(field("Line 4 description")).toHaveAttribute("aria-invalid", "true")
    expect(createInvoice).not.toHaveBeenCalled()
  })

  it("flags a just-added line once the user leaves it empty", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Add line" }))
    const description = await screen.findByRole("textbox", { name: "Line 4 description" })
    await waitFor(() => expect(description).toHaveFocus())
    act(() => description.blur())
    expect(await screen.findByText(COPY.V02)).toBeInTheDocument()
    expect(screen.getByText(COPY.B04(1))).toBeInTheDocument()
  })

  it("explains a blocked Create in its tooltip too", async () => {
    open()
    await ready()
    edit("Client email", "nope")
    await screen.findByText(COPY.B04(1))
    fireEvent.pointerEnter(primary(), { pointerType: "mouse" })
    fireEvent.mouseEnter(primary())
    fireEvent.mouseMove(primary())
    await waitFor(() => expect(screen.getAllByText(COPY.B04(1)).length).toBe(2), { timeout: 2000 })
  })

  it("asks for an address to send to before Create & send", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("switch", { name: COPY.sendSwitch }))
    expect(primary()).toHaveTextContent(COPY.createAndSend)
    expect(await screen.findByText(COPY.B05)).toBeInTheDocument()
    fireEvent.click(primary())
    await waitFor(() => expect(screen.getByRole("textbox", { name: COPY.sendTo })).toHaveFocus())
    // The Bill to email is the default address.
    edit("Client email", "ap@northwind.test")
    expect(screen.getByRole("textbox", { name: COPY.sendTo })).toHaveValue("ap@northwind.test")
    await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
    fireEvent.click(primary())
    await waitFor(() => expect(createInvoice).toHaveBeenCalled(), { timeout: 4000 })
    expect(lastCreateBody().clientEmail).toBe("ap@northwind.test")
  })
})

describe("Undo from a toast (UX-SPEC §7.4, §7.8)", () => {
  it("Lines grouped by project · Undo brings the lines back", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: COPY.groupingLines }))
    await waitFor(() => expect(field("Line 1 description")).toHaveValue(COPY.groupDescription("Northwind", 2)))
    const toastEl = screen.getByText(COPY.T05).closest('[role="status"]') as HTMLElement
    fireEvent.click(within(toastEl).getByRole("button", { name: COPY.undo }))
    await waitFor(() => expect(descriptions()).toEqual(["Launch video", "Teaser cut", "Colour grade"]))
  })
})

describe("Group by project: Headings (API-CONTRACT items[].groupLabel)", () => {
  it("puts each project's lines under a heading, edited in place, printed in Preview and sent with every line", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: COPY.groupingHeadings }))
    await waitFor(() => expect(descriptions()).toEqual(["Launch video", "Colour grade", "Teaser cut"]))
    expect(screen.getByRole("button", { name: COPY.groupingHeadings })).toHaveAttribute("aria-pressed", "true")
    // What each choice does sits behind the (?) after "Group by project" (help tips), not under the toggle.
    expect(screen.getByRole("button", { name: `About ${COPY.grouping}` })).toHaveAccessibleDescription(
      expect.stringContaining(COPY.groupingHelp.headings)
    )
    expect(screen.getByText(COPY.groupingHelp.headings, { exact: false })).not.toBeVisible()
    expect(screen.getByText(COPY.T06)).toBeInTheDocument()
    expect(field(COPY.aHeading(1))).toHaveValue("Northwind")
    expect(field(COPY.aHeading(3))).toHaveValue("Northwind Coffee")
    expect(screen.queryByRole("textbox", { name: COPY.aHeading(2) })).not.toBeInTheDocument()

    // Renaming the heading renames its whole run.
    edit(COPY.aHeading(1), "Launch campaign")

    // Add line below line 2: a manual line under the same heading, focused.
    fireEvent.click(screen.getByRole("button", { name: COPY.rowMenu(2) }))
    fireEvent.click(await screen.findByRole("menuitem", { name: COPY.addLineBelow }))
    const added = await screen.findByRole("textbox", { name: "Line 3 description" })
    await waitFor(() => expect(added).toHaveFocus())
    edit("Line 3 description", "Rush fee")
    edit(/^Line 3 rate/, "40")

    // Preview prints the headings as the PDF does: bold rows, no fields.
    fireEvent.click(screen.getByRole("radio", { name: COPY.modePreview }))
    const sheet = await screen.findByRole("region", { name: COPY.aPaperPreview("Northwind") })
    expect(within(sheet).getByText("Launch campaign").closest("[data-group-row]")).not.toBeNull()
    expect(within(sheet).getByText("Northwind Coffee").closest("[data-group-row]")).not.toBeNull()
    expect(within(sheet).queryAllByRole("textbox")).toHaveLength(0)
    fireEvent.click(screen.getByRole("button", { name: COPY.backToEditing }))

    await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
    fireEvent.click(primary())
    await waitFor(() => expect(createInvoice).toHaveBeenCalled(), { timeout: 4000 })
    expect(lastCreateBody().items?.map((i) => [i.description, i.groupLabel])).toEqual([
      ["Launch video", "Launch campaign"],
      ["Colour grade", "Launch campaign"],
      ["Rush fee", "Launch campaign"],
      ["Teaser cut", "Northwind Coffee"],
    ])
  })

  it("Off takes the headings away and Undo brings them back", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: COPY.groupingHeadings }))
    await waitFor(() => expect(field(COPY.aHeading(1))).toHaveValue("Northwind"))
    fireEvent.click(screen.getByRole("button", { name: COPY.groupingOff }))
    await waitFor(() => expect(screen.queryByRole("textbox", { name: COPY.aHeading(1) })).not.toBeInTheDocument())
    // The order chosen under headings stays.
    expect(descriptions()).toEqual(["Launch video", "Colour grade", "Teaser cut"])
    fireEvent.keyDown(screen.getByRole("region", { name: COPY.aPaperEdit }), { key: "z", ctrlKey: true })
    await waitFor(() => expect(field(COPY.aHeading(1))).toHaveValue("Northwind"))
  })
})

describe("Toolbar: redo, zoom, success (UX-SPEC §7.6, §10, §11.4)", () => {
  it("redoes with Ctrl+Shift+Z after an undo", async () => {
    open()
    await ready()
    edit("PO or reference", "PO-1")
    const region = screen.getByRole("region", { name: COPY.aPaperEdit })
    fireEvent.keyDown(region, { key: "z", ctrlKey: true })
    await waitFor(() => expect(field("PO or reference")).toHaveValue(""))
    fireEvent.keyDown(region, { key: "Z", ctrlKey: true, shiftKey: true })
    await waitFor(() => expect(field("PO or reference")).toHaveValue("PO-1"))
    expect(document.querySelector('[data-live="polite"]')).toHaveTextContent(COPY.A06(COPY.hChange("the PO / reference")))
  })

  it("zooms the paper in and out from the toolbar", async () => {
    open()
    await ready()
    const sheet = () => screen.getByRole("region", { name: COPY.aPaperEdit }).parentElement as HTMLElement
    fireEvent.click(screen.getByRole("button", { name: COPY.zoomIn }))
    await waitFor(() => expect(sheet().style.transform).toBe("scale(1.25)"))
    fireEvent.click(screen.getByRole("button", { name: COPY.zoomOut }))
    fireEvent.click(screen.getByRole("button", { name: COPY.zoomOut }))
    await waitFor(() => expect(sheet().style.transform).toBe("scale(0.75)"))
    // Remembered on this device.
    expect(localStorage.getItem("ht:invoice-editor:zoom")).toContain("0.75")
  })

  it("says the invoice was created, with View invoice", async () => {
    const add = vi.spyOn(toast, "add")
    const onViewInvoice = vi.fn()
    open({ onViewInvoice })
    await ready()
    fireEvent.click(primary())
    await waitFor(() => expect(add).toHaveBeenCalled(), { timeout: 4000 })
    const shown = add.mock.lastCall?.[0] as { title: string; description: string; actionProps: { onClick: () => void } }
    expect(shown.title).toBe(COPY.S01("INV-2026-1A2B3C4D"))
    expect(shown.description).toBe(COPY.S01b("$530"))
    shown.actionProps.onClick()
    expect(onViewInvoice).toHaveBeenCalledWith("inv-1")
  })
})

describe("Phone (UX-SPEC §13, §15.4)", () => {
  beforeEach(() => {
    // Below 768 px: no media query matches (jsdom has no matchMedia of its own).
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    })
  })

  afterEach(() => {
    Reflect.deleteProperty(window, "matchMedia")
  })

  async function phoneReady() {
    await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })
    // The back gesture's history entry is pushed a tick after opening.
    await waitFor(() => expect(window.history.state?.htInvoiceEditor).toBe(true))
  }

  it("shows the Invoice, Settings and Preview tabs, with line cards and a qty stepper", async () => {
    open()
    await phoneReady()
    expect(screen.getByRole("tab", { name: COPY.tabInvoice })).toHaveAttribute("aria-selected", "true")
    // Selected is never a lime fill (D12): the shared selected look instead.
    expect(screen.getByRole("tab", { name: COPY.tabInvoice }).className).not.toMatch(/(^|\s)bg-primary(\s|$)/)
    expect(screen.getByRole("list", { name: COPY.aLinesCaption })).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole("button", { name: COPY.qtyIncrease })[0])
    await waitFor(() => expect(field(/^Line 1 quantity/)).toHaveValue("2"))
    fireEvent.click(screen.getByRole("tab", { name: COPY.tabSettings }))
    expect(await screen.findByRole("complementary", { name: COPY.aPanel })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("tab", { name: COPY.tabPreview }))
    expect(await screen.findByRole("region", { name: COPY.aPaperPreview("Northwind") })).toBeInTheDocument()
  })

  it("Back closes at once when nothing changed", async () => {
    const { onOpenChange } = open()
    await phoneReady()
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: null }))
    })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("Back asks first when there are changes, and Keep editing arms it again", async () => {
    const { onOpenChange } = open()
    await phoneReady()
    edit("Notes", "Typed on the phone")
    const pushes = vi.spyOn(window.history, "pushState")
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: null }))
    })
    expect(await screen.findByText(COPY.C01)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: COPY.keepEditing }))
    await waitFor(() => expect(pushes).toHaveBeenCalledTimes(1))
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(field("Notes")).toHaveValue("Typed on the phone")
  })
})
