import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import {
  ApiError,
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

import { COPY } from "./invoice-copy"
import { InvoiceEditorDialog } from "./invoice-editor-dialog"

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

const lastCreateBody = () => vi.mocked(createInvoice).mock.lastCall?.[1] as CreateInvoiceRequest
const lastPreviewBody = () => vi.mocked(previewInvoice).mock.lastCall?.[1] as CreateInvoiceRequest
const field = (name: string | RegExp) => screen.getByRole("textbox", { name }) as HTMLInputElement
const primary = () => screen.getByRole("button", { name: /^(Create invoice|Create & send|Creating)/ })
const totalDue = () => paper().querySelector('[data-row="totalDue"]') as HTMLElement
const paper = () => screen.getByRole("region", { name: /^Invoice/ })

async function ready() {
  await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })
  await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
}

/** Types into a paper field the way a user does: focus, type, leave (the value commits on blur). */
function edit(name: string | RegExp, value: string) {
  const el = field(name)
  act(() => el.focus())
  fireEvent.change(el, { target: { value } })
  act(() => el.blur())
}

async function rowMenu(line: number, item: string) {
  fireEvent.click(screen.getByRole("button", { name: COPY.rowMenu(line) }))
  fireEvent.click(await screen.findByRole("menuitem", { name: item }))
}

async function createAndWait() {
  fireEvent.click(primary())
  await waitFor(() => expect(createInvoice).toHaveBeenCalled(), { timeout: 4000 })
  return lastCreateBody()
}

describe("InvoiceEditorDialog — the sheet", () => {
  it("opens on the client's priced tasks, checked by the server, and creates exactly what it previewed", async () => {
    const { onCreated, onOpenChange } = open()
    await ready()
    expect(field("Line 1 description")).toHaveValue("Launch video")
    expect(field("Line 2 description")).toHaveValue("Teaser cut")
    expect(within(totalDue()).getByText("$450.00")).toBeInTheDocument() // Total Due, PDF format
    const body = await createAndWait()
    expect(body).toEqual(lastPreviewBody())
    expect(body.taskIds).toEqual(["t-1", "t-2"])
    expect(body.items?.map((i) => i.taskId)).toEqual(["t-1", "t-2"])
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
    // The response carries its lines (V99): no session PDF source needed.
    expect(onCreated.mock.lastCall?.[1]).toBeNull()
    expect(onOpenChange).toHaveBeenCalledWith(false)
    // One Idempotency-Key per click.
    expect(vi.mocked(createInvoice).mock.lastCall?.[2]).toMatch(/^[0-9a-f-]{36}$/)
  })

  it("sends every field edited on the paper and in the panel", async () => {
    open()
    await ready()
    edit("Your business name", "Acme Film Co")
    edit("Your address", "12 Main St\nHanoi")
    edit("Your email", "billing@acme.test")
    edit("Invoice title", "Tax invoice")
    edit("Client name", "Northwind Ltd")
    edit("Client address", "1 Harbour Rd")
    edit("Client email", "ap@northwind.test")
    edit("Invoice number", "NW-2026-001")
    edit("Due date label", "Pay by")
    edit("PO or reference", "PO-77")
    edit("Line 1 description", "Launch video — final cut")
    edit(/^Line 1 quantity/, "2")
    edit(/^Line 1 rate/, "275.5")
    edit("Notes", "Thanks for the work!")
    edit("Terms", "Net 15")
    edit("Payment link", "https://pay.example.com/inv")

    // Due: Net 15 from the popover.
    fireEvent.click(screen.getByRole("button", { name: /^Due date: On Receipt/ }))
    fireEvent.click(await screen.findByRole("radio", { name: /Net 15/ }))
    fireEvent.click(screen.getByRole("button", { name: COPY.done }))

    // A line discount from the row menu.
    await rowMenu(2, COPY.addLineDiscount)
    edit(/^Line 2 discount/, "10")

    // Invoice discount (percent) and tax.
    fireEvent.click(screen.getByRole("button", { name: /^Discount: \+ Add discount/ }))
    fireEvent.change(await screen.findByRole("textbox", { name: "Discount (%)" }), { target: { value: "5" } })
    fireEvent.click(screen.getByRole("button", { name: COPY.done }))
    fireEvent.click(screen.getByRole("button", { name: /^Tax: \+ Add tax/ }))
    fireEvent.change(await screen.findByRole("textbox", { name: "Tax (%)" }), { target: { value: "8" } })
    fireEvent.click(screen.getByRole("button", { name: COPY.done }))

    // Panel: deposit and send.
    fireEvent.click(screen.getByRole("switch", { name: COPY.useDeposit }))
    fireEvent.click(screen.getByRole("switch", { name: COPY.sendSwitch }))
    expect(primary()).toHaveTextContent(COPY.createAndSend)

    await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
    const body = await createAndWait()
    const issue = body.issueDate?.slice(0, 10) ?? ""
    const due = new Date(`${issue}T00:00:00`)
    due.setDate(due.getDate() + 15)
    expect(body).toMatchObject({
      clientId: 7,
      billingProfileId: "bp-1",
      title: "Tax invoice",
      invoiceNumber: "NW-2026-001",
      dueDateLabel: "Pay by",
      poReference: "PO-77",
      notes: "Thanks for the work!",
      terms: "Net 15",
      paymentLink: "https://pay.example.com/inv",
      discountPercent: 5,
      taxPercent: 8,
      clientEmail: "ap@northwind.test",
      issuer: { name: "Acme Film Co", address: "12 Main St\nHanoi", email: "billing@acme.test" },
      billTo: { name: "Northwind Ltd", address: "1 Harbour Rd", email: "ap@northwind.test" },
    })
    expect(body.issueDate).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00$/)
    expect(body.dueDate?.slice(0, 10)).toBe(
      `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`,
    )
    expect(body.items).toEqual([
      { taskId: "t-1", description: "Launch video — final cut", quantity: 2, unitPrice: 275.5, discountPercent: null },
      { taskId: "t-2", description: "Teaser cut", quantity: 1, unitPrice: 150, discountPercent: 10 },
    ])
    // Deposit prefilled with the most it can take: the payable amount (capped by the server too).
    const payable = fakePreview(body).amountBeforeDeposit ?? 0
    expect(body.requestedDepositDeduction).toBeCloseTo(payable, 2)
  })

  it("prints defaults for blank fields and leaves them out of the request", async () => {
    open()
    await ready()
    // The agency name arrives with the preview and prefills From.
    await waitFor(() => expect(field("Your business name")).toHaveValue("Acme Studio"))
    expect(field("Invoice title")).toHaveValue("INVOICE")
    expect(field("Due date label")).toHaveValue("DUE DATE")
    edit("Invoice title", "")
    const body = await createAndWait()
    expect(body.title).toBeUndefined()
    expect(body.dueDateLabel).toBeUndefined()
    expect(body.invoiceNumber).toBeUndefined()
    expect(body.dueDate).toBeUndefined() // Due on receipt
    expect(body.discountPercent).toBeUndefined()
    expect(body.taxPercent).toBeUndefined()
    expect(body.clientEmail).toBeUndefined()
  })
})

describe("InvoiceEditorDialog — the settings panel's help tips (QA-OUTPUT/help-tips)", () => {
  /** The (?) after a panel field's label: named after it, holding the sentence that used to sit under the field. */
  function tip(topic: string) {
    return screen.getByRole("button", { name: `About ${topic}` })
  }

  it("keeps what the panel's fields do behind a (?) next to each label; the controls keep it as their description", async () => {
    open()
    await ready()

    expect(tip(COPY.bankDetails)).toHaveAccessibleDescription(COPY.bankHelp)
    expect(screen.getByRole("combobox", { name: COPY.bankDetails })).toHaveAccessibleDescription(COPY.bankHelp)
    expect(screen.getByText(COPY.bankHelp)).not.toBeVisible()

    expect(tip(COPY.currency)).toHaveAccessibleDescription(COPY.currencyHelp)
    // CurrencySelect passes aria-describedby to its trigger, so the picker keeps the sentence too.
    expect(screen.getByRole("combobox", { name: COPY.currencyAria })).toHaveAccessibleDescription(COPY.currencyHelp)
    expect(screen.getByText(COPY.currencyHelp)).not.toBeVisible()

    expect(tip(COPY.useDeposit)).toHaveAccessibleDescription(COPY.depositHelp(CLIENT.name))
    expect(screen.getByRole("switch", { name: COPY.useDeposit })).toHaveAccessibleDescription(
      COPY.depositHelp(CLIENT.name),
    )
    expect(screen.getByText(COPY.depositHelp(CLIENT.name))).not.toBeVisible()
    // The balance is a figure: it stays printed.
    expect(screen.getByText(/^Deposit balance /)).toBeVisible()

    // Every grouping choice is explained in one tip; the toggle keeps it as its description.
    const grouping = tip(COPY.grouping)
    for (const help of Object.values(COPY.groupingHelp)) {
      expect(grouping).toHaveAccessibleDescription(expect.stringContaining(help))
    }
    expect(screen.getByRole("group", { name: COPY.grouping })).toHaveAccessibleDescription(
      expect.stringContaining(COPY.groupingHelp.off),
    )

    // Send: the state line stays printed; the "Send to" field's explanation moves into its tip.
    expect(screen.getByText(COPY.sendOff(CLIENT.name))).toBeVisible()
    fireEvent.click(screen.getByRole("switch", { name: COPY.sendSwitch }))
    expect(await screen.findByRole("textbox", { name: COPY.sendTo })).toHaveAccessibleDescription(COPY.sendToHelp)
    expect(tip(COPY.sendTo)).toHaveAccessibleDescription(COPY.sendToHelp)
    expect(screen.getByText(COPY.sendToHelp)).not.toBeVisible()
  })
})

describe("InvoiceEditorDialog — the agency's name in the From block (owner decision 2026-10-20)", () => {
  it("opens filled with it, as text, with nothing to bill and no billing profile (no server preview yet)", async () => {
    vi.mocked(getUnbilledTasks).mockResolvedValue(ok([]))
    vi.mocked(getBillingProfiles).mockResolvedValue(ok([]))
    open({ agencyName: "  Lumen Studio  " })
    const name = (await screen.findByRole("textbox", { name: "Your business name" })) as HTMLInputElement
    expect(name).toHaveValue("Lumen Studio") // a value, not a placeholder
    await waitFor(() => expect(getUnbilledTasks).toHaveBeenCalled())
    expect(previewInvoice).not.toHaveBeenCalled()
    expect(screen.getByRole("textbox", { name: "Your business name" })).toHaveValue("Lumen Studio")
  })

  it("is sent on create, survives a focus without a change, and closes without asking (a prefill, not an edit)", async () => {
    const { onOpenChange } = open({ agencyName: "Lumen Studio" })
    await ready()
    expect(field("Your business name")).toHaveValue("Lumen Studio")
    act(() => field("Your business name").focus())
    act(() => field("Your business name").blur())
    expect(field("Your business name")).toHaveValue("Lumen Studio")
    expect(lastPreviewBody().issuer?.name).toBe("Lumen Studio")
    fireEvent.click(screen.getByRole("button", { name: COPY.cancel }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(screen.queryByText(COPY.C01)).not.toBeInTheDocument()
  })

  it("an edit on this invoice wins over the agency's name", async () => {
    open({ agencyName: "Lumen Studio" })
    await ready()
    edit("Your business name", "Lumen Films (trading name)")
    const body = await createAndWait()
    expect(body.issuer?.name).toBe("Lumen Films (trading name)")
  })

  it("Create sends the agency's name", async () => {
    open({ agencyName: "Lumen Studio" })
    await ready()
    const body = await createAndWait()
    expect(body.issuer?.name).toBe("Lumen Studio")
  })

  it("cleared, the field still shows (and the server prints) the agency's name; without it, the preview supplies it", async () => {
    const first = open({ agencyName: "Lumen Studio" })
    await ready()
    edit("Your business name", "")
    expect(field("Your business name")).toHaveValue("Lumen Studio")
    const body = await createAndWait()
    expect(body.issuer?.name).toBeUndefined() // blank: the server prints the agency's name
    first.unmount()
    localStorage.clear()

    open() // the caller doesn't know the agency's name: the server's preview fills it (fakePreview: "Acme Studio")
    await ready()
    await waitFor(() => expect(field("Your business name")).toHaveValue("Acme Studio"))
  })
})

describe("InvoiceEditorDialog — the client's last invoice", () => {
  const ADDRESS = ["1 Harbour Rd", "Haiphong"].join("\n")
  const last = {
    ...createdInvoice({ clientId: 7, taskIds: [], billingProfileId: "bp-1", requestedDepositDeduction: 0 }),
    invoiceNumber: "INV-2026-LAST",
    issueDate: "2026-09-30T00:00:00",
    terms: "Payment due within 15 days.",
    paymentLink: "https://pay.example.com/northwind",
    billTo: { name: "Northwind", address: ADDRESS, email: "ap@northwind.test" },
    issuer: { name: "Acme Studio", address: "12 Main St", email: "billing@acme.test" },
  }

  it("starts from its addresses, emails, terms and payment link — a prefill, not an edit", async () => {
    const { onOpenChange } = open({ previousInvoices: [last] })
    await ready()
    expect(field("Client address")).toHaveValue(ADDRESS)
    expect(field("Client email")).toHaveValue("ap@northwind.test")
    expect(field("Your address")).toHaveValue("12 Main St")
    expect(field("Your email")).toHaveValue("billing@acme.test")
    expect(field("Terms")).toHaveValue("Payment due within 15 days.")
    expect(field("Payment link")).toHaveValue("https://pay.example.com/northwind")
    expect(screen.getByText(/^Filled in from invoice INV-2026-LAST:/)).toBeInTheDocument()
    const body = await createAndWait()
    expect(body).toMatchObject({
      terms: "Payment due within 15 days.",
      paymentLink: "https://pay.example.com/northwind",
      billTo: { name: "Northwind", address: ADDRESS, email: "ap@northwind.test" },
      issuer: { address: "12 Main St", email: "billing@acme.test" },
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("closes without asking (nothing was edited), and Clear them empties the prefilled fields", async () => {
    const first = open({ previousInvoices: [last] })
    await ready()
    fireEvent.click(screen.getByRole("button", { name: COPY.cancel }))
    expect(first.onOpenChange).toHaveBeenCalledWith(false)
    expect(screen.queryByText(COPY.C01)).not.toBeInTheDocument()
    first.unmount()

    open({ previousInvoices: [last] })
    await ready()
    fireEvent.click(screen.getByRole("button", { name: COPY.prefillClear }))
    await waitFor(() => expect(field("Client address")).toHaveValue(""))
    expect(field("Terms")).toHaveValue("")
    expect(screen.queryByText(/^Filled in from invoice/)).not.toBeInTheDocument()
  })
})

describe("InvoiceEditorDialog — lines", () => {
  it("adds a manual line, focused, and bills it", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Add line" }))
    const description = await screen.findByRole("textbox", { name: "Line 3 description" })
    await waitFor(() => expect(description).toHaveFocus())
    edit("Line 3 description", "Rush fee")
    edit(/^Line 3 rate/, "50")
    await waitFor(() => expect(within(totalDue()).getByText("$500.00")).toBeInTheDocument(), { timeout: 4000 })
    const body = await createAndWait()
    expect(body.items?.[2]).toEqual({ taskId: null, description: "Rush fee", quantity: 1, unitPrice: 50, discountPercent: null })
    expect(body.taskIds).toEqual(["t-1", "t-2"])
  })

  it("duplicates a task line as a manual line (a task is billed once)", async () => {
    open()
    await ready()
    await rowMenu(1, COPY.duplicateLine)
    expect(await screen.findByText(COPY.T03)).toBeInTheDocument()
    expect(field("Line 2 description")).toHaveValue("Launch video")
    const body = await createAndWait()
    expect(body.items?.map((i) => i.taskId)).toEqual(["t-1", null, "t-2"])
    expect(body.taskIds).toEqual(["t-1", "t-2"])
  })

  it("removes a line with an Undo toast, and Ctrl+Z also brings it back", async () => {
    open()
    await ready()
    await rowMenu(1, COPY.removeLine)
    expect(await screen.findByText(COPY.T01)).toBeInTheDocument()
    expect(screen.getByText(COPY.T02("Launch video"))).toBeInTheDocument()
    expect(field("Line 1 description")).toHaveValue("Teaser cut")
    // The task is unticked in the panel: it stays unbilled.
    expect(screen.getByRole("checkbox", { name: COPY.billTask("Launch video") })).not.toBeChecked()
    // Undo in the toast restores the line at the same place.
    const toastEl = screen.getByText(COPY.T01).closest('[role="status"]') as HTMLElement
    fireEvent.click(within(toastEl).getByRole("button", { name: COPY.undo }))
    await waitFor(() => expect(field("Line 1 description")).toHaveValue("Launch video"))

    // Remove again, then undo from the keyboard (outside a text field).
    await rowMenu(2, COPY.removeLine)
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Line 2 description" })).not.toBeInTheDocument())
    fireEvent.keyDown(paper(), { key: "z", ctrlKey: true })
    await waitFor(() => expect(field("Line 2 description")).toHaveValue("Teaser cut"))
    // Announced in the polite live region.
    expect(document.querySelector('[data-live="polite"]')).toHaveTextContent(COPY.A05(COPY.hRemoveLine("Teaser cut")))
  })

  it("Ctrl+Z inside a text field is the browser's text undo, not the editor's", async () => {
    open()
    await ready()
    edit("Notes", "Hello")
    const notes = field("Notes")
    act(() => notes.focus())
    fireEvent.keyDown(notes, { key: "z", ctrlKey: true })
    act(() => notes.blur())
    expect(field("Notes")).toHaveValue("Hello")
  })

  it("reorders with the keyboard (Alt+Shift+arrows) and from the row menu", async () => {
    open()
    await ready()
    const first = field("Line 1 description")
    act(() => first.focus())
    fireEvent.keyDown(first, { key: "ArrowDown", altKey: true, shiftKey: true })
    await waitFor(() => expect(field("Line 1 description")).toHaveValue("Teaser cut"))
    expect(field("Line 2 description")).toHaveValue("Launch video")
    act(() => (document.activeElement as HTMLElement | null)?.blur())

    await rowMenu(2, COPY.moveUp)
    await waitFor(() => expect(field("Line 1 description")).toHaveValue("Launch video"))
    await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
    const body = await createAndWait()
    expect(body.items?.map((i) => i.taskId)).toEqual(["t-1", "t-2"])
  })

  it("Delete on a drag handle removes its line", async () => {
    open()
    await ready()
    const handle = screen.getByRole("button", { name: /^Reorder line 2: Teaser cut/ })
    fireEvent.keyDown(handle, { key: "Delete" })
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Line 2 description" })).not.toBeInTheDocument())
  })

  it("groups lines by project and ungroups them exactly as they were", async () => {
    open()
    await ready()
    edit(/^Line 1 rate/, "320")
    fireEvent.click(screen.getByRole("button", { name: COPY.groupingLines }))
    await waitFor(() =>
      expect(field("Line 1 description")).toHaveValue(COPY.groupDescription("Northwind", 1)),
    )
    expect(field("Line 2 description")).toHaveValue(COPY.groupDescription("Northwind Coffee", 1))
    expect(field(/^Line 1 rate/)).toHaveValue("$320.00")
    await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
    expect(lastPreviewBody().items?.every((i) => i.taskId === null)).toBe(true)
    expect(lastPreviewBody().taskIds).toEqual(["t-1", "t-2"])

    fireEvent.click(screen.getByRole("button", { name: COPY.groupingOff }))
    await waitFor(() => expect(field("Line 1 description")).toHaveValue("Launch video"))
    expect(field(/^Line 1 rate/)).toHaveValue("$320.00")
  })

  it("ticking and unticking tasks in the panel adds and removes their lines", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("checkbox", { name: COPY.billTask("Teaser cut") }))
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Line 2 description" })).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole("button", { name: COPY.clear }))
    await waitFor(() => expect(screen.getByText(COPY.emptyLines)).toBeInTheDocument())
    expect(screen.getByText(COPY.B03)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: COPY.selectAll }))
    await waitFor(() => expect(field("Line 2 description")).toBeInTheDocument())
  })
})

describe("InvoiceEditorDialog — totals and the server check", () => {
  it("shows the server's figures and flags a difference with the live forecast", async () => {
    vi.mocked(previewInvoice).mockImplementation(async (_ws, body) => ok(fakePreview(body, { bump: 1 })))
    open()
    await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })
    await waitFor(() => expect(screen.getByText(COPY.differs)).toBeInTheDocument(), { timeout: 4000 })
    // The server's subtotal is what's printed and invoiced.
    expect(within(paper()).getByText("$451.00", { selector: "span" })).toBeInTheDocument()
    expect(
      screen.getByText(COPY.M01("$451.00", "Subtotal", "$450.00"), { exact: false }),
    ).toBeInTheDocument()
  })

  it("caps the deposit at what the invoice is worth and prints Less Deposit with a net Total Due", async () => {
    open()
    await ready()
    fireEvent.click(screen.getByRole("switch", { name: COPY.useDeposit }))
    await waitFor(() => expect(within(paper()).getByText("-$450.00")).toBeInTheDocument(), { timeout: 4000 })
    expect(within(paper()).getByText("Less Deposit")).toBeInTheDocument()
    await waitFor(() => expect(within(totalDue()).getByText("$0.00")).toBeInTheDocument(), { timeout: 4000 })
  })

  it("says it couldn't check the totals and blocks Create until Retry", async () => {
    vi.mocked(previewInvoice).mockRejectedValue(new ApiError(500, "Lỗi máy chủ"))
    open()
    await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })
    expect(await screen.findByText(COPY.B06, {}, { timeout: 4000 })).toBeInTheDocument()
    expect(primary()).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(primary())
    expect(createInvoice).not.toHaveBeenCalled()
    vi.mocked(previewInvoice).mockImplementation(async (_ws, body) => ok(fakePreview(body)))
    fireEvent.click(screen.getAllByRole("button", { name: COPY.retry })[0])
    await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
    expect(primary()).not.toHaveAttribute("aria-disabled")
  })
})

describe("InvoiceEditorDialog — validation and blocked Create", () => {
  it("marks a bad field, explains why Create is blocked, and Create focuses the problem", async () => {
    open()
    await ready()
    edit(/^Line 1 quantity/, "")
    expect(await screen.findByText(COPY.V04)).toBeInTheDocument()
    expect(field(/^Line 1 quantity/)).toHaveAttribute("aria-invalid", "true")
    const reason = screen.getByText(COPY.B04(1))
    expect(primary()).toHaveAttribute("aria-disabled", "true")
    expect(primary()).toHaveAttribute("aria-describedby", reason.id)
    fireEvent.click(primary())
    await waitFor(() => expect(field(/^Line 1 quantity/)).toHaveFocus())
    expect(createInvoice).not.toHaveBeenCalled()
  })

  /**
   * QA S5 (BUG-S5-024). Each of these used to be accepted silently as a DIFFERENT number — QTY "1.5" as 15 (a tenfold
   * quantity on a real invoice), QTY "-1" as 1, RATE "-5" as 5, RATE "1e9" as 19, RATE "abc" as 0 — with no message and
   * Create still enabled. The cell must keep what was typed, say what is wrong, leave the figures on the last good
   * number and block Create.
   */
  describe("a number cell never rewrites what was typed into another number", () => {
    const cases: readonly [name: RegExp, typed: string, message: string][] = [
      [/^Line 1 quantity/, "1.5", COPY.V04],
      [/^Line 1 quantity/, "-1", COPY.V04],
      [/^Line 1 quantity/, "abc", COPY.V04],
      [/^Line 1 rate/, "-5", COPY.V05("120.50")],
      [/^Line 1 rate/, "1e9", COPY.V05("120.50")],
      [/^Line 1 rate/, "abc", COPY.V05("120.50")],
    ]
    for (const [name, typed, message] of cases) {
      it(`flags ${String(name)} = "${typed}" instead of accepting another number`, async () => {
        open()
        await ready()
        const before = within(totalDue()).getByText(/\$/).textContent
        edit(name, typed)
        expect(field(name)).toHaveValue(typed)
        expect(await screen.findByText(message)).toBeInTheDocument()
        expect(field(name)).toHaveAttribute("aria-invalid", "true")
        // The figures did not move: nothing was written from the malformed text.
        expect(within(totalDue()).getByText(/\$/).textContent).toBe(before)
        expect(screen.getByText(COPY.B04(1))).toBeInTheDocument()
        fireEvent.click(primary())
        await waitFor(() => expect(field(name)).toHaveFocus())
        expect(createInvoice).not.toHaveBeenCalled()
      })
    }

    it("still reads a grouped amount as itself, and takes the correction", async () => {
      open()
      await ready()
      edit(/^Line 1 rate/, "1,250.50")
      expect(await screen.findByText("$1250.50", { selector: "*" })).toBeInTheDocument()
      edit(/^Line 1 rate/, "abc")
      expect(await screen.findByText(COPY.V05("120.50"))).toBeInTheDocument()
      edit(/^Line 1 rate/, "99")
      await waitFor(() => expect(screen.queryByText(COPY.V05("120.50"))).not.toBeInTheDocument())
      expect(primary()).not.toHaveAttribute("aria-disabled")
    })
  })

  it("creates one invoice, and one row, for a double-click (QA S5, BUG-S5-028)", async () => {
    const { onCreated } = open()
    await ready()
    fireEvent.click(primary())
    fireEvent.click(primary())
    await waitFor(() => expect(createInvoice).toHaveBeenCalled(), { timeout: 4000 })
    expect(createInvoice).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1))
  })

  it("checks emails, the payment link and the line description", async () => {
    open()
    await ready()
    edit("Client email", "not-an-email")
    edit("Payment link", "ftp://files")
    edit("Line 2 description", "")
    expect(await screen.findByText(COPY.V11)).toBeInTheDocument()
    expect(screen.getByText(COPY.V16)).toBeInTheDocument()
    expect(screen.getByText(COPY.V02)).toBeInTheDocument()
    expect(screen.getByText(COPY.B04(3))).toBeInTheDocument()
  })

  it("explains that bank details are needed first", async () => {
    vi.mocked(getBillingProfiles).mockResolvedValue(ok([]))
    open()
    await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })
    expect(await screen.findByText(COPY.B02)).toBeInTheDocument()
    expect(screen.getByText(/Add the bank details invoices will show/)).toBeInTheDocument()
    fireEvent.click(primary())
    expect(createInvoice).not.toHaveBeenCalled()
  })

  it("warns about characters the PDF font can't print — not about Vietnamese, which prints", async () => {
    open()
    await ready()
    edit("Client name", "Công ty Đông Á")
    expect(screen.queryByText(COPY.W01("Đ"))).not.toBeInTheDocument()
    edit("Client name", "Công ty Đông Á 東京")
    expect(await screen.findByText(COPY.W01("東"))).toBeInTheDocument()
  })
})

describe("InvoiceEditorDialog — Edit and Preview as client", () => {
  it("previews exactly what prints: no inputs, no placeholders, the number to come", async () => {
    open()
    await ready()
    // The shared SegmentedToggle (WP3.F): a named radio group whose selected option is never a lime fill.
    const modes = screen.getByRole("radiogroup", { name: COPY.modeGroup })
    expect(within(modes).getByRole("radio", { name: COPY.modeEdit })).toHaveAttribute("aria-checked", "true")
    expect(within(modes).getByRole("radio", { name: COPY.modeEdit }).className).not.toMatch(/(^|\s)bg-primary(\s|$)/)
    fireEvent.click(screen.getByRole("radio", { name: COPY.modePreview }))
    const sheet = await screen.findByRole("region", { name: COPY.aPaperPreview("Northwind") })
    expect(within(sheet).queryAllByRole("textbox")).toHaveLength(0)
    expect(within(sheet).queryByText(COPY.notes)).not.toBeInTheDocument()
    expect(within(sheet).queryByText(COPY.addDiscount)).not.toBeInTheDocument()
    expect(within(sheet).getByText(/^# INV-\d{4}-••••••••$/)).toBeInTheDocument()
    expect(within(sheet).getByText("On Receipt")).toBeInTheDocument()
    expect(within(sheet).getByText("Launch video")).toBeInTheDocument()
    expect(screen.getByText(COPY.P01("Northwind"))).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: COPY.backToEditing }))
    expect(await screen.findByRole("region", { name: COPY.aPaperEdit })).toBeInTheDocument()
  })
})

describe("InvoiceEditorDialog — closing and the local draft", () => {
  it("closes at once when nothing was changed", async () => {
    const { onOpenChange } = open()
    await ready()
    fireEvent.click(screen.getAllByRole("button", { name: COPY.close })[0])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("asks before closing with changes, and Keep editing keeps them", async () => {
    const { onOpenChange } = open()
    await ready()
    edit("Notes", "Keep me")
    fireEvent.click(screen.getByRole("button", { name: COPY.cancel }))
    expect(await screen.findByText(COPY.C01)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: COPY.keepEditing }))
    await waitFor(() => expect(screen.queryByText(COPY.C01)).not.toBeInTheDocument())
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(field("Notes")).toHaveValue("Keep me")
    fireEvent.click(screen.getByRole("button", { name: COPY.cancel }))
    fireEvent.click(await screen.findByRole("button", { name: COPY.closeAnyway }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("brings the draft back on the next opening, and Discard empties it", async () => {
    const first = open()
    await ready()
    edit("Notes", "Draft notes")
    edit("PO or reference", "PO-9")
    fireEvent.click(screen.getByRole("button", { name: COPY.cancel }))
    fireEvent.click(await screen.findByRole("button", { name: COPY.closeAnyway }))
    first.unmount()

    open()
    expect(await screen.findByText("Draft restored")).toBeInTheDocument()
    await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })
    expect(field("Notes")).toHaveValue("Draft notes")
    expect(field("PO or reference")).toHaveValue("PO-9")
    fireEvent.click(screen.getByRole("button", { name: "Discard" }))
    await waitFor(() => expect(field("Notes")).toHaveValue(""))
    expect(screen.queryByText("Draft restored")).not.toBeInTheDocument()
  })

  it("drops the lines of draft tasks that can't be billed any more", async () => {
    const first = open()
    await ready()
    edit("Notes", "x")
    fireEvent.click(screen.getByRole("button", { name: COPY.cancel }))
    fireEvent.click(await screen.findByRole("button", { name: COPY.closeAnyway }))
    first.unmount()

    vi.mocked(getUnbilledTasks).mockResolvedValue(ok([TASKS[0]]))
    open()
    expect(await screen.findByText(COPY.N02(1), {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByRole("textbox", { name: "Line 2 description" })).not.toBeInTheDocument()
  })

  it("removes the draft once the invoice is created", async () => {
    open()
    await ready()
    edit("Notes", "Created")
    await createAndWait()
    await waitFor(() =>
      expect(Object.keys(localStorage).some((key) => key.includes(":invoice:"))).toBe(false),
    )
  })
})

describe("InvoiceEditorDialog — shortcuts", () => {
  it("Ctrl+Enter from a field commits it and creates", async () => {
    open()
    await ready()
    const notes = field("Notes")
    act(() => notes.focus())
    fireEvent.change(notes, { target: { value: "Typed right before" } })
    fireEvent.keyDown(notes, { key: "Enter", ctrlKey: true })
    await waitFor(() => expect(createInvoice).toHaveBeenCalled(), { timeout: 4000 })
    expect(lastCreateBody().notes).toBe("Typed right before")
  })

  it("? shows the keyboard shortcuts", async () => {
    open()
    await ready()
    fireEvent.keyDown(paper(), { key: "?" })
    expect(await screen.findByText(COPY.scMove)).toBeInTheDocument()
  })

  it("Esc in a field puts back what it held", async () => {
    open()
    await ready()
    const title = field("Invoice title")
    act(() => title.focus())
    fireEvent.change(title, { target: { value: "Changed" } })
    fireEvent.keyDown(title, { key: "Escape" })
    expect(title).toHaveValue("INVOICE")
  })
})

describe("InvoiceEditorDialog — create errors", () => {
  it("marks the invoice number when the server says it is taken (1629)", async () => {
    vi.mocked(createInvoice).mockRejectedValue(
      new ApiError(409, "Số hoá đơn đã tồn tại: invoiceNumber", 1629, { invoiceNumber: "đã tồn tại" }),
    )
    open()
    await ready()
    edit("Invoice number", "NW-1")
    await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
    fireEvent.click(primary())
    expect((await screen.findAllByText(COPY.V14, {}, { timeout: 4000 })).length).toBeGreaterThan(0)
    expect(field("Invoice number")).toHaveAttribute("aria-invalid", "true")
    expect(screen.queryByText(/đã tồn tại/)).not.toBeInTheDocument()
  })

  it("keeps the editor open on another failure, in English, and retries with the same key", async () => {
    vi.mocked(createInvoice).mockRejectedValueOnce(new ApiError(500, "Lỗi không xác định", 4242))
    const { onOpenChange } = open()
    await ready()
    fireEvent.click(primary())
    expect((await screen.findAllByText(COPY.createFailed, {}, { timeout: 4000 })).length).toBeGreaterThan(0)
    expect(screen.queryByText("Lỗi không xác định")).not.toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    const firstKey = vi.mocked(createInvoice).mock.calls[0][2]
    fireEvent.click(primary())
    await waitFor(() => expect(createInvoice).toHaveBeenCalledTimes(2))
    expect(vi.mocked(createInvoice).mock.calls[1][2]).toBe(firstKey)
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("1602 on create: re-reads the tasks and takes the lines of those that left", async () => {
    vi.mocked(getUnbilledTasks).mockResolvedValueOnce(ok(TASKS)).mockResolvedValueOnce(ok([TASKS[0]]))
    vi.mocked(createInvoice).mockRejectedValue(new ApiError(400, "Task đã huỷ", 1602))
    open()
    await ready()
    fireEvent.click(primary())
    expect((await screen.findAllByText(COPY.N01[1602], {}, { timeout: 4000 })).length).toBeGreaterThan(0)
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Line 2 description" })).not.toBeInTheDocument())
    expect(getUnbilledTasks).toHaveBeenCalledTimes(2)
  })

  it("shows the plan gate when invoicing isn't in the plan", async () => {
    vi.mocked(getUnbilledTasks).mockRejectedValue(new ApiError(403, "Gói không có", 1272))
    open()
    expect(await screen.findByText(COPY.E06, {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: COPY.seePlans })).toHaveAttribute("href", "/dashboard/settings/billing")
  })

  it("shows a load error with Try again", async () => {
    vi.mocked(getUnbilledTasks).mockRejectedValueOnce(new ApiError(500, "x")).mockResolvedValue(ok(TASKS))
    open()
    expect(await screen.findByText(COPY.E03, {}, { timeout: 4000 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: COPY.tryAgain }))
    expect(await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })).toBeInTheDocument()
  })
})
