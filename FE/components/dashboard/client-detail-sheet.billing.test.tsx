import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type {
  ApiResponse,
  ClientResponse,
  InvoiceResponse,
  PageResponse,
  PaymentResponse,
  TaskListItemResponse,
} from "@/lib/api"
import {
  getClientContacts,
  getClientInvoices,
  getClientPayments,
  getTasks,
  listPayrollPeriods,
  recordPayment,
} from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, okResponse, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import { toast } from "@/components/ui/toast"
import ClientDetailSheet, { agencyNameFor, invoicesInPeriod } from "./client-detail-sheet"

// Only the calls the sheet makes are replaced; types and everything else in the API module stay real.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getTasks: vi.fn(),
    getTask: vi.fn(),
    getClientInvoices: vi.fn(),
    getClientPayments: vi.fn(),
    getClientContacts: vi.fn(),
    recordPayment: vi.fn(),
    listPayrollPeriods: vi.fn(),
  }
})

const moneyAccess = vi.hoisted(() => ({ mode: "WORKSPACE" }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ profile: { role: "OWNER" }, workspaceRole: "OWNER", access: { permissions: { VIEW_MONEY: { mode: moneyAccess.mode, clientIds: [] } } } }),
}))

vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()
  return { ...actual, useClientTree: () => ({ byId: new Map() }) }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function page<T>(content: T[]): PageResponse<T> {
  return {
    content,
    totalElements: content.length,
    totalPages: 1,
    number: 0,
    size: content.length,
    first: true,
    last: true,
    empty: content.length === 0,
  }
}

const CLIENT = {
  id: 2,
  name: "Northwind",
  parentId: null,
  status: "ACTIVE",
  tier: "A",
  inputQuality: 4,
  paymentRating: 4,
  depositBalance: 0,
  acceptsRequests: false,
  brandFolderId: null,
  brandKind: "CLIENT",
  subsidiaries: null,
} as unknown as ClientResponse

function invoice(status: string): InvoiceResponse {
  return {
    id: "inv-1",
    invoiceNumber: "INV-2026-AB12",
    clientId: 2,
    workspaceId: "ws-1",
    createdBy: "u-1",
    issueDate: "2026-10-01T00:00:00",
    dueDate: null,
    subtotalAmount: 300,
    depositDeducted: 50,
    clientDepositDeducted: 50,
    totalDue: 250,
    status,
    payrollPeriodId: null,
    payrollPeriodName: null,
  }
}

const PART_PAYMENT: PaymentResponse = {
  id: "pay-1",
  clientId: 2,
  workspaceId: "ws-1",
  invoiceId: "inv-1",
  amount: 100,
  paidAt: "2026-10-05T10:00:00",
  method: null,
  note: null,
  recordedById: "u-1",
}

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  moneyAccess.mode = "WORKSPACE"
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(emptyPeriodList()))
  vi.mocked(getTasks).mockReset().mockResolvedValue(ok(page<TaskListItemResponse>([])))
  vi.mocked(getClientPayments).mockReset().mockResolvedValue(ok([]))
  vi.mocked(getClientContacts).mockReset().mockResolvedValue(ok([]))
  vi.mocked(getClientInvoices).mockReset()
  vi.mocked(recordPayment).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

describe("ClientDetailSheet — billing (QA VQ-01, VQ-02)", () => {
  it("hides invoice amounts and stops billing reads after money access is revoked", async () => {
    vi.mocked(getClientInvoices).mockResolvedValue(ok([invoice("SENT")]))
    const view = render(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)
    await screen.findByText(/Invoice INV-2026-AB12/)
    const previousReads = vi.mocked(getClientInvoices).mock.calls.length
    moneyAccess.mode = "OFF"
    view.rerender(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)
    expect(screen.queryByText(/Invoice INV-2026-AB12/)).not.toBeInTheDocument()
    expect(screen.queryByText("Billing history")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Create invoice" })).not.toBeInTheDocument()
    await waitFor(() => expect(getClientInvoices).toHaveBeenCalledTimes(previousReads))
  })

  it("shows the invoice's net total and keeps it Sent after a part payment, as the server reports", async () => {
    // The server keeps the invoice SENT: $100 doesn't cover the $250 due.
    vi.mocked(getClientInvoices).mockResolvedValue(ok([invoice("SENT")]))
    vi.mocked(recordPayment).mockResolvedValue(ok(PART_PAYMENT))
    render(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)

    expect(await screen.findByText("Invoice INV-2026-AB12")).toBeInTheDocument()
    expect(screen.getByText("$250")).toBeInTheDocument() // totalDue as stored — net of the $50 deposit
    expect(screen.getByText("Sent")).toBeInTheDocument()

    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }))
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "100" } })
    fireEvent.change(screen.getByRole("combobox", { name: /For invoice/ }), { target: { value: "inv-1" } })
    fireEvent.click(screen.getByRole("button", { name: "Record" }))

    await waitFor(() => expect(toastAdd).toHaveBeenCalled())
    // Opened once, then read again after the payment — no status patched in on the client.
    expect(getClientInvoices).toHaveBeenCalledTimes(2)
    expect(screen.getByText("Sent")).toBeInTheDocument()
    expect(screen.queryByText("Paid")).not.toBeInTheDocument()
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Invoice INV-2026-AB12 stays Sent until its payments reach $250." })
    )
  })

  it("shows Paid once the server says the payments cover the total due", async () => {
    vi.mocked(getClientInvoices)
      .mockResolvedValueOnce(ok([invoice("SENT")]))
      .mockResolvedValueOnce(ok([invoice("PAID")]))
    vi.mocked(recordPayment).mockResolvedValue(ok({ ...PART_PAYMENT, amount: 250 }))
    render(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)

    expect(await screen.findByText("Sent")).toBeInTheDocument()
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }))
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "250" } })
    fireEvent.change(screen.getByRole("combobox", { name: /For invoice/ }), { target: { value: "inv-1" } })
    fireEvent.click(screen.getByRole("button", { name: "Record" }))

    expect(await screen.findByText("Paid")).toBeInTheDocument()
    expect(screen.queryByText("Sent")).not.toBeInTheDocument()
  })
})

describe("ClientDetailSheet — the dong and the agency's name (owner decision 2026-10-20)", () => {
  it("lists a dong invoice's total as \"1.500.000 đ\" (stored currency VND), others as before", async () => {
    const vnd = { ...invoice("SENT"), id: "inv-vnd", invoiceNumber: "INV-2026-VND1", totalDue: 1500000, currency: "VND" }
    const usd = { ...invoice("SENT"), currency: "USD" }
    vi.mocked(getClientInvoices).mockResolvedValue(ok([vnd, usd]))
    render(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)
    expect(await screen.findByText("Invoice INV-2026-VND1")).toBeInTheDocument()
    expect(screen.getByText("1.500.000 đ")).toBeInTheDocument()
    expect(screen.getByText("$250")).toBeInTheDocument()
    // The payments panel's invoice choice too.
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }))
    expect(screen.getByRole("option", { name: "Invoice INV-2026-VND1 · 1.500.000 đ" })).toBeInTheDocument()
  })

  it("lists an invoice in another currency with its own symbol and cents, in Billing history and the invoice choice", async () => {
    const eur = { ...invoice("SENT"), id: "inv-eur", invoiceNumber: "INV-2026-EUR1", totalDue: 980, currency: "€" }
    const aud = { ...invoice("SENT"), id: "inv-aud", invoiceNumber: "INV-2026-AUD1", totalDue: 1250, currency: "AUD" }
    const usd = { ...invoice("SENT"), currency: "$" }
    vi.mocked(getClientInvoices).mockResolvedValue(ok([eur, aud, usd]))
    render(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)
    expect(await screen.findByText("Invoice INV-2026-EUR1")).toBeInTheDocument()
    expect(screen.getByText("€980.00")).toBeInTheDocument()
    expect(screen.getByText("A$1,250.00")).toBeInTheDocument()
    expect(screen.getByText("$250")).toBeInTheDocument()
    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }))
    expect(screen.getByRole("option", { name: "Invoice INV-2026-EUR1 · €980.00" })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: "Invoice INV-2026-AUD1 · A$1,250.00" })).toBeInTheDocument()
  })

  it("names the agency a workspace belongs to: its own team, else the active one", () => {
    const profiles = [
      { id: "p-1", name: "Lumen Studio" },
      { id: "p-2", name: "Other Team" },
    ]
    const workspaces = [{ id: "ws-1", profileId: "p-1" }]
    expect(agencyNameFor("ws-1", { profile: profiles[1], profiles, workspaces })).toBe("Lumen Studio")
    expect(agencyNameFor("ws-9", { profile: profiles[1], profiles, workspaces })).toBe("Other Team")
    expect(agencyNameFor("ws-1", { profile: { id: "p-3", name: "  " } })).toBeNull()
    expect(agencyNameFor("ws-1", {})).toBeNull()
  })
})

describe("ClientDetailSheet — invoices by payroll period (round C)", () => {
  const OCT_INVOICE = { ...invoice("SENT"), payrollPeriodId: "pp-oct", payrollPeriodName: "October 2026" }
  const SEP_INVOICE = {
    ...invoice("PAID"),
    id: "inv-2",
    invoiceNumber: "INV-2026-SEP1",
    payrollPeriodId: "pp-sep",
    payrollPeriodName: "September 2026",
  }
  const LOOSE_INVOICE = { ...invoice("SENT"), id: "inv-3", invoiceNumber: "INV-2026-NONE" }

  function billingHistory() {
    const heading = screen.getByRole("heading", { name: "Billing history" })
    return within(heading.parentElement?.parentElement as HTMLElement)
  }

  it("names each invoice's period and filters the list by period (all / one / without)", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(testPeriodList()))
    vi.mocked(getClientInvoices).mockResolvedValue(ok([OCT_INVOICE, SEP_INVOICE, LOOSE_INVOICE]))
    render(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)

    expect(await screen.findByText(/Invoice INV-2026-SEP1/)).toBeInTheDocument()
    expect(screen.getByText(/· October 2026/)).toBeInTheDocument()
    expect(screen.getByText(/· September 2026/)).toBeInTheDocument()

    async function pick(name: string | RegExp) {
      const trigger = billingHistory().getByRole("combobox", { name: "Show invoices of payroll period" })
      await waitFor(() => expect(trigger).toBeEnabled())
      fireEvent.click(trigger)
      const option = within(await screen.findByRole("listbox")).getByRole("option", { name })
      fireEvent.pointerDown(option)
      fireEvent.click(option)
    }

    await pick(/September 2026/)
    await waitFor(() => expect(screen.queryByText(/Invoice INV-2026-AB12/)).not.toBeInTheDocument())
    expect(screen.getByText(/Invoice INV-2026-SEP1/)).toBeInTheDocument()

    await pick("Without a period")
    expect(await screen.findByText(/Invoice INV-2026-NONE/)).toBeInTheDocument()
    expect(screen.queryByText(/Invoice INV-2026-SEP1/)).not.toBeInTheDocument()

    // The list itself is read once, unfiltered: the payments panel needs every invoice.
    expect(getClientInvoices).toHaveBeenCalledWith("ws-1", 2)
  })

  it("says so when a period has no invoice for this client", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(testPeriodList()))
    vi.mocked(getClientInvoices).mockResolvedValue(ok([SEP_INVOICE]))
    render(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)
    await screen.findByText(/Invoice INV-2026-SEP1/)

    const trigger = billingHistory().getByRole("combobox", { name: "Show invoices of payroll period" })
    await waitFor(() => expect(trigger).toBeEnabled())
    fireEvent.click(trigger)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: /October 2026/ })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
    expect(await screen.findByText("No invoices for Northwind in October 2026.")).toBeInTheDocument()
  })

  it("has no period filter while the workspace has no period", async () => {
    vi.mocked(getClientInvoices).mockResolvedValue(ok([invoice("SENT")]))
    render(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)
    await screen.findByText(/Invoice INV-2026-AB12/)
    await waitFor(() => expect(listPayrollPeriods).toHaveBeenCalled())
    expect(screen.queryByRole("combobox", { name: "Show invoices of payroll period" })).not.toBeInTheDocument()
  })

  it("invoicesInPeriod keeps all, one period's, or the ones without a period", () => {
    const all = [OCT_INVOICE, SEP_INVOICE, LOOSE_INVOICE]
    expect(invoicesInPeriod(all, "all")).toHaveLength(3)
    expect(invoicesInPeriod(all, "pp-oct").map((i) => i.id)).toEqual(["inv-1"])
    expect(invoicesInPeriod(all, "none").map((i) => i.id)).toEqual(["inv-3"])
  })
})

describe("ClientDetailSheet — a late invoice list (final review 2026-10-19)", () => {
  // The sheet's content is keyed by client (ClientDetailSheet → ClientDetailContent key): switching clients mounts a new
  // instance, so the answer for the client shown before lands on the unmounted one and is dropped.
  it("drops the answer for the client shown before: it never lists (or prefills) another client's invoices", async () => {
    const OTHER = { ...CLIENT, id: 3, name: "Contoso" } as ClientResponse
    let answerFirst: (value: ApiResponse<InvoiceResponse[]>) => void = () => {}
    vi.mocked(getClientInvoices).mockImplementation((_ws, clientId) =>
      clientId === CLIENT.id
        ? new Promise((resolve) => {
            answerFirst = resolve
          })
        : Promise.resolve(ok([{ ...invoice("SENT"), id: "inv-9", invoiceNumber: "INV-2026-CONT", clientId: 3 }])),
    )
    const view = render(<ClientDetailSheet client={CLIENT} onOpenChange={() => {}} workspaceId="ws-1" />)
    await waitFor(() => expect(getClientInvoices).toHaveBeenCalledWith("ws-1", CLIENT.id))
    view.rerender(<ClientDetailSheet client={OTHER} onOpenChange={() => {}} workspaceId="ws-1" />)
    expect(await screen.findByText("Invoice INV-2026-CONT")).toBeInTheDocument()

    await act(async () => answerFirst(ok([invoice("SENT")])))

    expect(screen.queryByText("Invoice INV-2026-AB12")).not.toBeInTheDocument()
    expect(screen.getByText("Invoice INV-2026-CONT")).toBeInTheDocument()
  })
})
