import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type {
  ApiResponse,
  ClientResponse,
  InvoiceResponse,
  PageResponse,
  PaymentResponse,
  TaskListItemResponse,
} from "@/lib/api"
import { getClientContacts, getClientInvoices, getClientPayments, getTasks, recordPayment } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import ClientDetailSheet from "./client-detail-sheet"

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
  }
})

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ profile: { role: "OWNER" }, workspaceRole: "OWNER" }),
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
