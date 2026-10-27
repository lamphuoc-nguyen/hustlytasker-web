import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { ApiResponse, ClientResponse, InvoiceResponse, PaymentResponse } from "@/lib/api"
import { ApiError, deletePayment, getClientPayments, recordPayment } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import ClientPaymentsPanel, {
  deletedFromInvoiceNote,
  newPaymentKey,
  paymentErrorMessage,
  recordedAgainstInvoiceNote,
} from "./client-payments-panel"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getClientPayments: vi.fn(), recordPayment: vi.fn(), deletePayment: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const CLIENT = { id: 7, name: "Northwind", depositBalance: 0 } as unknown as ClientResponse

function invoice(status: string, overrides: Partial<InvoiceResponse> = {}): InvoiceResponse {
  return {
    id: "inv-1",
    invoiceNumber: "INV-2026-AB12",
    clientId: 7,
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
    ...overrides,
  }
}

function payment(overrides: Partial<PaymentResponse> = {}): PaymentResponse {
  return {
    id: "pay-1",
    clientId: 7,
    workspaceId: "ws-1",
    invoiceId: "inv-1",
    amount: 100,
    paidAt: "2026-10-05T10:00:00",
    method: null,
    note: null,
    recordedById: "u-1",
    ...overrides,
  }
}

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.mocked(getClientPayments).mockReset().mockResolvedValue(ok([]))
  vi.mocked(recordPayment).mockReset()
  vi.mocked(deletePayment).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

function renderPanel(invoices: InvoiceResponse[], reloadInvoices: () => Promise<InvoiceResponse[] | null>) {
  render(<ClientPaymentsPanel workspaceId="ws-1" client={CLIENT} invoices={invoices} reloadInvoices={reloadInvoices} />)
}

async function recordAgainstInvoice(amount: string) {
  fireEvent.click(await screen.findByRole("button", { name: "Record payment" }))
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: amount } })
  fireEvent.change(screen.getByRole("combobox", { name: /For invoice/ }), { target: { value: "inv-1" } })
  fireEvent.click(screen.getByRole("button", { name: "Record" }))
}

/**
 * QA S5 (BUG-S5-029) — a payment carries no currency of its own: the server stores the number and compares an
 * invoice's payments straight against its `totalDue`, so a payment tied to an invoice is in THAT invoice's currency.
 * The field said "Amount (USD)" whatever the invoice was, so 10 against a 1.500.000 đ invoice was taken in and
 * confirmed as "Recorded $10 …until its payments reach 1.500.000 đ" — two units in one sentence, no conversion
 * anywhere. Nothing is converted now either; the screen just names the unit it is actually using.
 */
describe("ClientPaymentsPanel — the currency a payment is recorded in", () => {
  const dongInvoice = invoice("SENT", { currency: "VND", subtotalAmount: 1500000, totalDue: 1500000, depositDeducted: 0, clientDepositDeducted: 0 })

  it("asks for the amount in the chosen invoice's currency, and confirms it in that currency", async () => {
    vi.mocked(recordPayment).mockResolvedValue(ok(payment({ amount: 10 })))
    renderPanel([dongInvoice], vi.fn().mockResolvedValue([dongInvoice]))

    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }))
    expect(screen.getByText("Amount (USD)")).toBeInTheDocument()

    fireEvent.change(screen.getByRole("combobox", { name: /For invoice/ }), { target: { value: "inv-1" } })
    expect(screen.getByText("Amount (VND)")).toBeInTheDocument()
    expect(screen.queryByText("Amount (USD)")).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "10" } })
    fireEvent.click(screen.getByRole("button", { name: "Record" }))

    await waitFor(() => expect(toastAdd).toHaveBeenCalled())
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Recorded 10 đ from Northwind" })
    )
  })

  it("lists a recorded payment, and the total, in the currency of the invoice it paid", async () => {
    vi.mocked(getClientPayments).mockResolvedValue(ok([payment({ amount: 1500000 })]))
    renderPanel([dongInvoice], vi.fn())

    expect(await screen.findByText("1.500.000 đ")).toBeInTheDocument()
    expect(screen.getByText(/Received 1\.500\.000 đ in total/)).toBeInTheDocument()
  })

  it("keeps each currency's total apart instead of adding dong to dollars", async () => {
    const usd = invoice("SENT", { id: "inv-2", invoiceNumber: "INV-2026-USD", totalDue: 400.13, depositDeducted: 0, clientDepositDeducted: 0 })
    vi.mocked(getClientPayments).mockResolvedValue(
      ok([payment({ amount: 1500000 }), payment({ id: "pay-2", invoiceId: "inv-2", amount: 400.13 })])
    )
    renderPanel([dongInvoice, usd], vi.fn())

    expect(await screen.findByText(/Received 1\.500\.000 đ · \$400 in total/)).toBeInTheDocument()
  })
})

describe("ClientPaymentsPanel — recording against an invoice (QA VQ-02)", () => {
  it("tells the admin the invoice is paid only once its payments cover the total due", async () => {
    renderPanel([invoice("SENT")], vi.fn())

    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }))
    fireEvent.change(screen.getByRole("combobox", { name: /For invoice/ }), { target: { value: "inv-1" } })

    // The rule sits behind the (?) after "For invoice" (help tips) and stays the select's description.
    const rule = "The invoice is marked paid once its payments cover the total due."
    expect(screen.getByRole("button", { name: "About For invoice" })).toHaveAccessibleDescription(rule)
    expect(screen.getByRole("combobox", { name: /For invoice/ })).toHaveAccessibleDescription(rule)
    expect(screen.getByText(rule)).not.toBeVisible()
    expect(screen.queryByText(/Recording this marks the invoice as paid/)).not.toBeInTheDocument()
    // The option shows the server's total due, already net of the deposit.
    expect(screen.getByRole("option", { name: "Invoice INV-2026-AB12 · $250" })).toBeInTheDocument()
  })

  it("does not offer an invoice the deposit fully covered ($0 due) or a paid/void one", async () => {
    renderPanel(
      [
        invoice("SENT"),
        invoice("SENT", { id: "inv-0", invoiceNumber: "INV-2026-ZERO", totalDue: 0, clientDepositDeducted: 300 }),
        invoice("PAID", { id: "inv-p", invoiceNumber: "INV-2026-PAID" }),
        invoice("VOID", { id: "inv-v", invoiceNumber: "INV-2026-VOID" }),
      ],
      vi.fn(),
    )

    fireEvent.click(await screen.findByRole("button", { name: "Record payment" }))

    const options = screen.getAllByRole("option").map((o) => o.textContent)
    expect(options).toContain("Invoice INV-2026-AB12 · $250")
    expect(options.some((o) => o?.includes("INV-2026-ZERO"))).toBe(false)
    expect(options.some((o) => o?.includes("INV-2026-PAID") || o?.includes("INV-2026-VOID"))).toBe(false)
  })

  it("re-reads the invoices after a part payment and says the invoice stays Sent", async () => {
    vi.mocked(recordPayment).mockResolvedValue(ok(payment({ amount: 100 })))
    const reload = vi.fn().mockResolvedValue([invoice("SENT")])
    renderPanel([invoice("SENT")], reload)

    await recordAgainstInvoice("100")

    await waitFor(() => expect(toastAdd).toHaveBeenCalled())
    expect(reload).toHaveBeenCalledTimes(1)
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "success",
        description: "Invoice INV-2026-AB12 stays Sent until its payments reach $250.",
      })
    )
  })

  it("says paid when the re-read invoice is PAID", async () => {
    vi.mocked(recordPayment).mockResolvedValue(ok(payment({ amount: 250 })))
    const reload = vi.fn().mockResolvedValue([invoice("PAID")])
    renderPanel([invoice("SENT")], reload)

    await recordAgainstInvoice("250")

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({ description: "Invoice INV-2026-AB12 is now marked paid." })
      )
    )
  })

  it("shows 1593 in English, unpicks the voided invoice and re-reads the list", async () => {
    vi.mocked(recordPayment).mockRejectedValue(
      new ApiError(400, "Hoá đơn đã huỷ, không ghi nhận thanh toán vào hoá đơn này", 1593)
    )
    const reload = vi.fn().mockResolvedValue([invoice("VOID")])
    renderPanel([invoice("SENT")], reload)

    await recordAgainstInvoice("100")

    expect(await screen.findByText("This invoice was voided, so it can't take a payment.")).toBeInTheDocument()
    expect(screen.queryByText(/Hoá đơn đã huỷ/)).not.toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("combobox", { name: /For invoice/ })).toHaveValue("")
    expect(toastAdd).not.toHaveBeenCalled()
  })
})

describe("ClientPaymentsPanel — deleting a payment (QA VQ-02)", () => {
  it("re-reads the invoices and says when the invoice is no longer paid", async () => {
    vi.mocked(getClientPayments).mockResolvedValue(ok([payment({ amount: 250 })]))
    vi.mocked(deletePayment).mockResolvedValue(ok(null))
    const reload = vi.fn().mockResolvedValue([invoice("SENT")])
    renderPanel([invoice("PAID")], reload)

    fireEvent.click(await screen.findByRole("button", { name: "Delete payment" }))
    fireEvent.click(screen.getByRole("button", { name: "Delete" }))

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Payment deleted", description: "Invoice INV-2026-AB12 is no longer marked paid." })
      )
    )
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/stays marked as paid/)).not.toBeInTheDocument()
  })

  it("does not touch the invoices for a payment that wasn't tied to one", async () => {
    vi.mocked(getClientPayments).mockResolvedValue(ok([payment({ invoiceId: null })]))
    vi.mocked(deletePayment).mockResolvedValue(ok(null))
    const reload = vi.fn()
    renderPanel([invoice("SENT")], reload)

    fireEvent.click(await screen.findByRole("button", { name: "Delete payment" }))
    fireEvent.click(screen.getByRole("button", { name: "Delete" }))

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: "Payment deleted", description: undefined }))
    )
    expect(reload).not.toHaveBeenCalled()
  })
})

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** The operation key the panel sent with its `call`-th recordPayment (0-based). */
const keyOf = (call: number) => vi.mocked(recordPayment).mock.calls[call][2]

async function openFormWith(amount: string) {
  fireEvent.click(await screen.findByRole("button", { name: "Record payment" }))
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: amount } })
}

const clickRecord = () => fireEvent.click(screen.getByRole("button", { name: "Record" }))

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe("ClientPaymentsPanel — one operation key per payment (QA VQ-03)", () => {
  it("sends a UUID key with the payment, and the same key when the admin tries again after a failure", async () => {
    vi.mocked(recordPayment)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(ok(payment({ invoiceId: null })))
    renderPanel([], vi.fn())

    await openFormWith("100")
    clickRecord()
    expect(await screen.findByText("Couldn't record the payment.")).toBeInTheDocument()
    clickRecord()

    await waitFor(() => expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "success" })))
    expect(recordPayment).toHaveBeenCalledTimes(2)
    expect(vi.mocked(recordPayment).mock.calls[0][0]).toBe("ws-1")
    expect(vi.mocked(recordPayment).mock.calls[0][1]).toEqual({ clientId: 7, amount: 100 })
    expect(keyOf(0)).toMatch(UUID_V4)
    expect(keyOf(1)).toBe(keyOf(0))
  })

  it("makes a new key once the form is edited", async () => {
    vi.mocked(recordPayment)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(ok(payment({ invoiceId: null, amount: 120 })))
    renderPanel([], vi.fn())

    await openFormWith("100")
    clickRecord()
    expect(await screen.findByText("Couldn't record the payment.")).toBeInTheDocument()
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "120" } })
    clickRecord()

    await waitFor(() => expect(recordPayment).toHaveBeenCalledTimes(2))
    expect(vi.mocked(recordPayment).mock.calls[1][1]).toEqual({ clientId: 7, amount: 120 })
    expect(keyOf(1)).toMatch(UUID_V4)
    expect(keyOf(1)).not.toBe(keyOf(0))
  })

  it("makes a new key for the next payment after a success, even for the same amount", async () => {
    vi.mocked(recordPayment)
      .mockResolvedValueOnce(ok(payment({ id: "pay-1", invoiceId: null })))
      .mockResolvedValueOnce(ok(payment({ id: "pay-2", invoiceId: null })))
    renderPanel([], vi.fn())

    await openFormWith("100")
    clickRecord()
    await waitFor(() => expect(toastAdd).toHaveBeenCalledTimes(1))
    await openFormWith("100")
    clickRecord()
    await waitFor(() => expect(toastAdd).toHaveBeenCalledTimes(2))

    expect(keyOf(1)).not.toBe(keyOf(0))
    expect(await screen.findByText("Received $200 in total.")).toBeInTheDocument()
  })

  it("reuses the key for a second submit while the first is in flight, and lists the payment once", async () => {
    const first = deferred<ApiResponse<PaymentResponse>>()
    const second = deferred<ApiResponse<PaymentResponse>>()
    vi.mocked(recordPayment).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    renderPanel([], vi.fn())

    await openFormWith("100")
    const form = screen.getByRole("button", { name: "Record" }).closest("form") as HTMLFormElement
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(recordPayment).toHaveBeenCalledTimes(2)
    expect(keyOf(1)).toBe(keyOf(0))

    // The server answers a repeated key with the payment it already recorded.
    first.resolve(ok(payment({ id: "pay-1", invoiceId: null })))
    second.resolve(ok(payment({ id: "pay-1", invoiceId: null })))

    expect(await screen.findByText("Received $100 in total.")).toBeInTheDocument()
    await waitFor(() => expect(toastAdd).toHaveBeenCalledTimes(1))
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Recorded $100 from Northwind" }))
  })

  it("drops a key the server refused (1600): English message, payments re-read, a new key next time", async () => {
    vi.mocked(recordPayment)
      .mockRejectedValueOnce(
        new ApiError(409, "Idempotency-Key này đã được dùng cho một khoản thu khác — tạo key mới cho khoản thu mới", 1600)
      )
      .mockResolvedValueOnce(ok(payment({ invoiceId: null })))
    renderPanel([], vi.fn())

    await openFormWith("100")
    clickRecord()
    expect(
      await screen.findByText(
        "This payment was already submitted with different details. Check the payments list, then try again."
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/Idempotency-Key/)).not.toBeInTheDocument()
    await waitFor(() => expect(getClientPayments).toHaveBeenCalledTimes(2))

    clickRecord()
    await waitFor(() => expect(recordPayment).toHaveBeenCalledTimes(2))
    expect(keyOf(1)).toMatch(UUID_V4)
    expect(keyOf(1)).not.toBe(keyOf(0))
  })

  it("newPaymentKey builds a version 4 UUID where crypto.randomUUID is missing (plain http)", () => {
    const real = globalThis.crypto
    vi.stubGlobal("crypto", { getRandomValues: (array: Uint8Array) => real.getRandomValues(array) })
    try {
      const a = newPaymentKey()
      const b = newPaymentKey()
      expect(a).toMatch(UUID_V4)
      expect(b).toMatch(UUID_V4)
      expect(a).not.toBe(b)
    } finally {
      vi.unstubAllGlobals()
    }
    expect(newPaymentKey()).toMatch(UUID_V4)
  })
})

describe("payment notes and errors", () => {
  it("recordedAgainstInvoiceNote follows the server's status", () => {
    expect(recordedAgainstInvoiceNote(invoice("PAID"), "INV-1")).toBe("Invoice INV-1 is now marked paid.")
    expect(recordedAgainstInvoiceNote(invoice("SENT"), "INV-1")).toBe(
      "Invoice INV-1 stays Sent until its payments reach $250."
    )
    // The list couldn't be read again: say only what is certain.
    expect(recordedAgainstInvoiceNote(undefined, "INV-1")).toBe("Recorded against invoice INV-1.")
  })

  it("deletedFromInvoiceNote compares the status before and after", () => {
    expect(deletedFromInvoiceNote(invoice("PAID"), invoice("SENT"), "INV-1")).toBe("Invoice INV-1 is no longer marked paid.")
    expect(deletedFromInvoiceNote(invoice("PAID"), invoice("PAID"), "INV-1")).toBe(
      "Invoice INV-1 is still paid: the payments left cover its total due."
    )
    expect(deletedFromInvoiceNote(invoice("SENT"), invoice("SENT"), "INV-1")).toBeUndefined()
    expect(deletedFromInvoiceNote(invoice("VOID"), invoice("VOID"), "INV-1")).toBeUndefined()
    expect(deletedFromInvoiceNote(invoice("PAID"), undefined, "INV-1")).toBe(
      "Invoice INV-1 was updated to match the payments left."
    )
  })

  it("paymentErrorMessage never shows the backend's Vietnamese message", () => {
    expect(paymentErrorMessage(new ApiError(400, "Hoá đơn đã huỷ", 1593), "Couldn't record the payment.")).toBe(
      "This invoice was voided, so it can't take a payment."
    )
    expect(paymentErrorMessage(new ApiError(404, "Hoá đơn không tồn tại", 1362), "x")).toBe(
      "That invoice isn't one of this client's. Pick another one."
    )
    expect(paymentErrorMessage(new ApiError(400, "Số tiền thanh toán không hợp lệ", 1206), "x")).toBe(
      "Enter an amount above zero."
    )
    expect(paymentErrorMessage(new ApiError(400, "Lỗi lạ", 4242), "Couldn't record the payment.")).toBe(
      "Couldn't record the payment."
    )
    expect(paymentErrorMessage(new ApiError(429, "Quá nhiều yêu cầu"), "x")).toBe(
      "Too many changes in a short time. Try again in a minute."
    )
  })
})
