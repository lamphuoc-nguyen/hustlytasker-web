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
import type { ApiResponse, BillingProfileResponse, CreateInvoiceRequest, UnbilledTaskResponse } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, okResponse } from "@/lib/test-fixtures/payroll-periods"
import { CLIENT, PROFILE, createdInvoice, fakePreview, ok, task } from "@/lib/test-fixtures/invoice-editor"

import { COPY } from "./invoice-copy"
import { InvoiceEditorDialog } from "./invoice-editor-dialog"

/**
 * Final review (2026-10-19): the editor's fixes — Create commits a field typed in the settings drawer, the leave-confirm
 * dialog takes no editor shortcut, the opening's setup survives an early Undo, a toast's Undo never reverts a later edit,
 * Discard leaves nothing to save, the mismatch callout names the server's balance, the phone's Settings tab reads once,
 * and Alt+Shift+arrows stay with multi-line text.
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
  Reflect.deleteProperty(window, "matchMedia")
  vi.restoreAllMocks()
})

/** Emulates a viewport: `wide` ≥ 1280 px, `medium` 768-1279 px, `narrow` below. */
function viewport(kind: "medium" | "narrow") {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) =>
      ({
        matches: kind === "medium" && query === "(min-width: 768px)",
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  })
}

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
const lastCreateBody = () => vi.mocked(createInvoice).mock.lastCall?.[1] as CreateInvoiceRequest
const descriptions = () =>
  [...document.querySelectorAll<HTMLTextAreaElement>('[data-field$=".description"]')].map((el) => el.value)
const region = () => screen.getByRole("region", { name: COPY.aPaperEdit })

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

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe("Create commits the field being typed, wherever it is", () => {
  it("Ctrl+Enter in the settings drawer (768-1279 px) sends the address just typed in Send to", async () => {
    viewport("medium")
    open()
    await ready()
    edit("Client email", "ap@northwind.test")
    fireEvent.click(screen.getByRole("button", { name: COPY.settings }))
    fireEvent.click(await screen.findByRole("switch", { name: COPY.sendSwitch }))
    const sendTo = await screen.findByRole("textbox", { name: COPY.sendTo })
    await waitFor(() => expect(sendTo).toHaveValue("ap@northwind.test"))
    act(() => sendTo.focus())
    fireEvent.change(sendTo, { target: { value: "accounts@other.test" } })
    // No blur: the keys go straight to Create, from inside the drawer (a portal of the editor).
    fireEvent.keyDown(sendTo, { key: "Enter", ctrlKey: true })
    await waitFor(() => expect(createInvoice).toHaveBeenCalled(), { timeout: 4000 })
    expect(lastCreateBody().clientEmail).toBe("accounts@other.test")
  })
})

describe("Close without creating the invoice?", () => {
  it("takes no editor shortcut: Ctrl+Enter never creates, Ctrl+Z never changes the sheet behind it", async () => {
    open()
    await ready()
    edit("Notes", "Changed")
    fireEvent.keyDown(region(), { key: "Escape" })
    const keep = await screen.findByRole("button", { name: COPY.keepEditing })
    fireEvent.keyDown(keep, { key: "Enter", ctrlKey: true })
    fireEvent.keyDown(keep, { key: "z", ctrlKey: true })
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(createInvoice).not.toHaveBeenCalled()
    fireEvent.click(keep)
    await waitFor(() => expect(screen.queryByText(COPY.C01)).not.toBeInTheDocument())
    expect(field("Notes")).toHaveValue("Changed")
  })
})

describe("The opening's setup is not an edit Undo can take back", () => {
  it("an edit made before the lists arrive is undone alone: the ticked tasks and the bank details stay", async () => {
    const tasks = deferred<ApiResponse<UnbilledTaskResponse[]>>()
    const profiles = deferred<ApiResponse<BillingProfileResponse[]>>()
    vi.mocked(getUnbilledTasks).mockReturnValue(tasks.promise)
    vi.mocked(getBillingProfiles).mockReturnValue(profiles.promise)
    open()
    const po = await screen.findByRole("textbox", { name: "PO or reference" }, { timeout: 4000 })
    act(() => po.focus())
    fireEvent.change(po, { target: { value: "PO-EARLY" } })
    act(() => po.blur())
    await act(async () => {
      tasks.resolve(ok(TASKS))
      profiles.resolve(ok([PROFILE]))
    })
    await ready()
    expect(descriptions()).toEqual(["Launch video", "Teaser cut"])

    fireEvent.keyDown(region(), { key: "z", ctrlKey: true })
    await waitFor(() => expect(field("PO or reference")).toHaveValue(""))
    expect(descriptions()).toEqual(["Launch video", "Teaser cut"])
    expect(screen.queryByText(COPY.noBankDetails)).not.toBeInTheDocument()
    expect(screen.queryByText(COPY.B02)).not.toBeInTheDocument()
  })
})

describe("A toast's Undo undoes its own step only", () => {
  it("goes away once another edit is made, so it can never revert that edit", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: COPY.groupingHeadings }))
    expect(await screen.findByText(COPY.T06)).toBeInTheDocument()
    edit("Notes", "Hello")
    await waitFor(() => expect(screen.queryByText(COPY.T06)).not.toBeInTheDocument())
    expect(field("Notes")).toHaveValue("Hello")
    expect(screen.getByRole("button", { name: COPY.groupingHeadings })).toHaveAttribute("aria-pressed", "true")
  })

  it("still undoes its step while that step is the newest", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: COPY.groupingHeadings }))
    const toastEl = (await screen.findByText(COPY.T06)).closest('[role="status"]') as HTMLElement
    fireEvent.click(within(toastEl).getByRole("button", { name: COPY.undo }))
    await waitFor(() => expect(screen.queryByRole("textbox", { name: COPY.aHeading(1) })).not.toBeInTheDocument())
    expect(screen.getByRole("button", { name: COPY.groupingOff })).toHaveAttribute("aria-pressed", "true")
  })
})

describe("Discard of a restored draft", () => {
  it("leaves nothing to save and nothing to ask on close (and stays undoable)", async () => {
    const first = open()
    await ready()
    edit("Notes", "Draft notes")
    fireEvent.click(screen.getByRole("button", { name: COPY.cancel }))
    fireEvent.click(await screen.findByRole("button", { name: COPY.closeAnyway }))
    first.unmount()

    const { onOpenChange } = open()
    expect(await screen.findByText("Draft restored")).toBeInTheDocument()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Discard" }))
    await waitFor(() => expect(field("Notes")).toHaveValue(""))
    // The autosave runs 300 ms after a change: nothing is written back.
    await new Promise((resolve) => setTimeout(resolve, 700))
    expect(Object.keys(localStorage).some((key) => key.includes(":invoice:"))).toBe(false)
    expect(screen.getByRole("button", { name: COPY.undo })).not.toBeDisabled()
    fireEvent.click(screen.getByRole("button", { name: COPY.cancel }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(screen.queryByText(COPY.C01)).not.toBeInTheDocument()
  })
})

describe("The figures callout", () => {
  async function withDeposit(preview: (body: CreateInvoiceRequest) => ReturnType<typeof fakePreview>) {
    vi.mocked(previewInvoice).mockImplementation(async (_ws, body) => ok(preview(body)))
    open()
    await ready()
    fireEvent.click(screen.getByRole("switch", { name: COPY.useDeposit }))
  }

  it("names the client's balance as the server read it when that balance changed", async () => {
    await withDeposit((body) => fakePreview(body, { balance: 40 }))
    expect(
      await screen.findByText(COPY.M02("Northwind", "$40.00"), { exact: false }, { timeout: 4000 }),
    ).toBeInTheDocument()
  })

  it("says rounding — never a balance change — when the balance is the same", async () => {
    await withDeposit((body) => {
      const p = fakePreview(body)
      return p.expectedDepositDeduction > 0
        ? { ...p, expectedDepositDeduction: p.expectedDepositDeduction - 0.01, totalDue: p.totalDue + 0.01 }
        : p
    })
    expect(await screen.findByText(COPY.M03, { exact: false }, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByText(/deposit balance is now/)).not.toBeInTheDocument()
  })
})

describe("Phone: the Settings tab", () => {
  it("is read once, with a count that agrees with its number", async () => {
    viewport("narrow")
    open()
    await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })
    fireEvent.click(screen.getByRole("tab", { name: COPY.tabSettings }))
    fireEvent.click(await screen.findByRole("switch", { name: COPY.sendSwitch }))
    edit(COPY.sendTo, "nope")
    fireEvent.click(screen.getByRole("tab", { name: /^Invoice$/ }))
    expect(await screen.findByRole("tab", { name: "Settings, 1 needs attention" })).toBeInTheDocument()
  })
})

describe("Alt+Shift+arrows in a description", () => {
  it("leave a multi-line description to the text (selection), and still move a one-line one", async () => {
    open()
    await ready()
    edit("Line 1 description", "Launch video\nDirector's cut")
    const first = field("Line 1 description")
    act(() => first.focus())
    fireEvent.keyDown(first, { key: "ArrowDown", altKey: true, shiftKey: true })
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(descriptions()).toEqual(["Launch video\nDirector's cut", "Teaser cut"])
    act(() => first.blur())

    const second = field("Line 2 description")
    act(() => second.focus())
    second.setSelectionRange(0, 6)
    fireEvent.keyDown(second, { key: "ArrowUp", altKey: true, shiftKey: true })
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(descriptions()).toEqual(["Launch video\nDirector's cut", "Teaser cut"])
    second.setSelectionRange(2, 2)
    fireEvent.keyDown(second, { key: "ArrowUp", altKey: true, shiftKey: true })
    await waitFor(() => expect(descriptions()).toEqual(["Teaser cut", "Launch video\nDirector's cut"]))
  })
})

describe("Copy", () => {
  it("agrees with its count", () => {
    expect(COPY.T04b(1, "October 2026")).toBe("1 task line from October 2026 was removed.")
    expect(COPY.T04b(2, "October 2026")).toBe("2 task lines from October 2026 were removed.")
    expect(COPY.settingsAttention(1)).toBe("Settings, 1 needs attention")
    expect(COPY.settingsAttention(2)).toBe("Settings, 2 need attention")
  })
})
