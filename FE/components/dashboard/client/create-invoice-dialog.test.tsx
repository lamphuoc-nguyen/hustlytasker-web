import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type {
  ApiResponse,
  BillingProfileResponse,
  ClientResponse,
  InvoicePreviewResponse,
  UnbilledTaskResponse,
} from "@/lib/api"
import {
  ApiError,
  createInvoice,
  getBillingProfiles,
  getUnbilledTasks,
  listPayrollPeriods,
  previewInvoice,
} from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { AUG_2026, emptyPeriodList, okResponse, testPeriodList, SEP_2026 } from "@/lib/test-fixtures/payroll-periods"
import { CreateInvoiceDialog, depositCapNote, invoiceErrorMessage, invoicePeriodFilter } from "./create-invoice-dialog"

// Only the reads the dialog makes are replaced; types and everything else in the API module stay real.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getUnbilledTasks: vi.fn(),
    getBillingProfiles: vi.fn(),
    previewInvoice: vi.fn(),
    createInvoice: vi.fn(),
    listPayrollPeriods: vi.fn(),
  }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const CLIENT = {
  id: 7,
  name: "Northwind",
  parentId: null,
  status: "ACTIVE",
  tier: "A",
  inputQuality: 4,
  paymentRating: 4,
  depositBalance: 1000,
  acceptsRequests: false,
  brandFolderId: null,
  brandKind: "CLIENT",
  subsidiaries: null,
} as unknown as ClientResponse

const TASK: UnbilledTaskResponse = {
  id: "t-1",
  title: "Launch video",
  clientId: 7,
  jobPriceUSD: 300,
  payrollPeriodId: null,
  payrollPeriodName: null,
}

const PROFILE = {
  id: "bp-1",
  profileName: "Main USD account",
  beneficiaryName: "Velox Studio",
  bankName: "Test Bank",
  accountNumber: "000",
  swiftCode: null,
  address: null,
  currency: "USD",
  isDefault: true,
} as unknown as BillingProfileResponse

function preview(overrides: Partial<InvoicePreviewResponse>): InvoicePreviewResponse {
  return {
    items: [{ taskId: "t-1", description: "Launch video", quantity: 1, unitPrice: 300, amount: 300 }],
    subtotalAmount: 300,
    requestedDepositDeduction: 0,
    currentDepositBalance: 1000,
    expectedDepositDeduction: 0,
    totalDue: 300,
    payrollPeriodId: null,
    payrollPeriodName: null,
    ...overrides,
  }
}

beforeEach(() => {
  // A workspace without any payroll period unless a test says otherwise: no period picker, every unbilled task.
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(emptyPeriodList()))
  vi.mocked(getUnbilledTasks).mockReset().mockResolvedValue(ok([TASK]))
  vi.mocked(getBillingProfiles).mockReset().mockResolvedValue(ok([PROFILE]))
  vi.mocked(previewInvoice).mockReset()
  vi.mocked(createInvoice).mockReset()
})

async function openWithDeposit(amount: string) {
  render(
    <CreateInvoiceDialog open onOpenChange={() => {}} client={CLIENT} workspaceId="ws-1" onCreated={() => {}} />
  )
  const deposit = await screen.findByRole("spinbutton")
  fireEvent.change(deposit, { target: { value: amount } })
}

/** The amount on the same row as `label` in the totals block. */
async function totalsRow(label: string) {
  const cell = await screen.findByText(label, {}, { timeout: 2000 })
  return within(cell.parentElement as HTMLElement)
}

describe("CreateInvoiceDialog totals (QA VQ-01)", () => {
  it("shows the deposit the server will use and its net total — the deposit is not subtracted twice", async () => {
    vi.mocked(previewInvoice).mockImplementation(async (_ws, body) =>
      ok(
        body.requestedDepositDeduction === 50
          ? preview({ requestedDepositDeduction: 50, expectedDepositDeduction: 50, totalDue: 250 })
          : preview({})
      )
    )
    await openWithDeposit("50")

    expect((await totalsRow("Deposit used")).getByText("−$50")).toBeInTheDocument()
    expect((await totalsRow("Total due")).getByText("$250")).toBeInTheDocument()
    expect(screen.getByText("$300", { selector: "span.tabular-nums" })).toBeInTheDocument() // subtotal
    expect(screen.queryByText("$200")).not.toBeInTheDocument()
    expect(screen.queryByText(/covers the whole invoice|left in the deposit balance/)).not.toBeInTheDocument()
  })

  it("uses the server's capped deposit, not the amount typed, when that is more than the subtotal", async () => {
    vi.mocked(previewInvoice).mockImplementation(async (_ws, body) =>
      ok(
        body.requestedDepositDeduction === 500
          ? preview({ requestedDepositDeduction: 500, expectedDepositDeduction: 300, totalDue: 0 })
          : preview({})
      )
    )
    await openWithDeposit("500")

    expect((await totalsRow("Deposit used")).getByText("−$300")).toBeInTheDocument()
    expect((await totalsRow("Total due")).getByText("$0")).toBeInTheDocument()
    expect(screen.queryByText("−$500")).not.toBeInTheDocument()
    expect(screen.getByText("The deposit covers the whole invoice, so only $300 of it is used.")).toBeInTheDocument()
  })

  it("leaves the deposit line out when none will be used", async () => {
    vi.mocked(previewInvoice).mockResolvedValue(ok(preview({})))
    await openWithDeposit("0")

    expect((await totalsRow("Total due")).getByText("$300")).toBeInTheDocument()
    expect(screen.queryByText("Deposit used")).not.toBeInTheDocument()
  })
})

describe("CreateInvoiceDialog — a task that can't be billed any more (QA VQ-06)", () => {
  const CANCELLED_TASK: UnbilledTaskResponse = { ...TASK, id: "t-2", title: "Cancelled cut", jobPriceUSD: 200 }
  const NOT_BILLABLE = new ApiError(400, "Task đã huỷ hoặc đã lưu trữ, không thể lập hoá đơn", 1602)
  const NOTICE =
    "A task was cancelled or archived since this list loaded, so it was taken off. Check the total and try again."

  function openDialog() {
    render(
      <CreateInvoiceDialog open onOpenChange={() => {}} client={CLIENT} workspaceId="ws-1" onCreated={() => {}} />
    )
  }

  it("re-reads the unbilled tasks when the preview answers 1602, and totals what is left", async () => {
    vi.mocked(getUnbilledTasks)
      .mockResolvedValueOnce(ok([TASK, CANCELLED_TASK]))
      .mockResolvedValueOnce(ok([TASK]))
    vi.mocked(previewInvoice).mockImplementation(async (_ws, body) => {
      if (body.taskIds.includes("t-2")) throw NOT_BILLABLE
      return ok(preview({}))
    })
    openDialog()

    expect(await screen.findByText(NOTICE, {}, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.queryByText(/Task đã huỷ/)).not.toBeInTheDocument()
    expect(getUnbilledTasks).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(screen.queryByText("Cancelled cut")).not.toBeInTheDocument())
    expect((await totalsRow("Total due")).getByText("$300")).toBeInTheDocument()
    expect(vi.mocked(previewInvoice).mock.lastCall?.[1].taskIds).toEqual(["t-1"])
  })

  it("re-reads the unbilled tasks when create answers 1602, instead of showing the backend's text", async () => {
    vi.mocked(getUnbilledTasks).mockResolvedValueOnce(ok([TASK])).mockResolvedValueOnce(ok([]))
    vi.mocked(previewInvoice).mockResolvedValue(ok(preview({})))
    vi.mocked(createInvoice).mockRejectedValue(NOT_BILLABLE)
    openDialog()

    await totalsRow("Total due")
    fireEvent.click(screen.getByRole("button", { name: "Create invoice" }))

    expect(await screen.findByText(NOTICE)).toBeInTheDocument()
    expect(await screen.findByText("Nothing left to invoice for Northwind.")).toBeInTheDocument()
    expect(getUnbilledTasks).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/Task đã huỷ/)).not.toBeInTheDocument()
  })

  it("never shows the backend's Vietnamese message for other failures", async () => {
    vi.mocked(previewInvoice).mockResolvedValue(ok(preview({})))
    vi.mocked(createInvoice).mockRejectedValue(new ApiError(400, "Lỗi không xác định", 4242))
    openDialog()

    await totalsRow("Total due")
    fireEvent.click(screen.getByRole("button", { name: "Create invoice" }))

    expect(await screen.findByText("Couldn't create the invoice.")).toBeInTheDocument()
    expect(screen.queryByText("Lỗi không xác định")).not.toBeInTheDocument()
    expect(getUnbilledTasks).toHaveBeenCalledTimes(1)
  })

  it("invoiceErrorMessage words the invoice codes in English", () => {
    expect(invoiceErrorMessage(NOT_BILLABLE, "x")).toBe(NOTICE)
    expect(invoiceErrorMessage(new ApiError(403, "Đã đạt số hoá đơn tối đa trong tháng của gói", 1275), "x")).toBe(
      "You've reached your plan's invoice limit for this month."
    )
    expect(invoiceErrorMessage(new ApiError(429, "Thao tác quá nhiều lần"), "x")).toBe(
      "Too many changes in a short time. Try again in a minute."
    )
    expect(invoiceErrorMessage(new ApiError(400, "Lỗi lạ", 4242), "Couldn't create the invoice.")).toBe(
      "Couldn't create the invoice."
    )
  })
})

describe("depositCapNote", () => {
  it("says nothing when the whole request is used", () => {
    expect(depositCapNote(preview({ requestedDepositDeduction: 50, expectedDepositDeduction: 50, totalDue: 250 }))).toBeNull()
    expect(depositCapNote(preview({}))).toBeNull()
  })

  it("explains a cap at the subtotal", () => {
    expect(
      depositCapNote(preview({ requestedDepositDeduction: 400, expectedDepositDeduction: 300, totalDue: 0 }))
    ).toBe("The deposit covers the whole invoice, so only $300 of it is used.")
  })

  it("explains a cap at the balance the server sees", () => {
    expect(
      depositCapNote(
        preview({ requestedDepositDeduction: 120, currentDepositBalance: 80, expectedDepositDeduction: 80, totalDue: 220 })
      )
    ).toBe("Only $80 is left in the deposit balance, so that's what will be used.")
  })

  it("handles an invoice with nothing to pay", () => {
    expect(
      depositCapNote(preview({ subtotalAmount: 0, requestedDepositDeduction: 20, expectedDepositDeduction: 0, totalDue: 0 }))
    ).toBe("There's nothing to pay on this invoice, so no deposit is used.")
  })
})

describe("CreateInvoiceDialog — payroll period (round C)", () => {
  const OCT_TASK: UnbilledTaskResponse = {
    ...TASK,
    payrollPeriodId: "pp-oct",
    payrollPeriodName: "October 2026",
  }
  const SEP_TASK: UnbilledTaskResponse = {
    ...TASK,
    id: "t-2",
    title: "Teaser",
    jobPriceUSD: 100,
    payrollPeriodId: "pp-sep",
    payrollPeriodName: "September 2026",
  }

  function openDialog() {
    render(
      <CreateInvoiceDialog open onOpenChange={() => {}} client={CLIENT} workspaceId="ws-1" onCreated={() => {}} />
    )
  }

  async function pickPeriod(name: string | RegExp) {
    const trigger = await screen.findByRole("combobox", { name: "Payroll period" })
    await waitFor(() => expect(trigger).toBeEnabled())
    fireEvent.click(trigger)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
  }

  beforeEach(() => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(testPeriodList()))
  })

  it("defaults to the newest open period and bills it: list, preview and create all carry it", async () => {
    vi.mocked(getUnbilledTasks).mockResolvedValue(ok([OCT_TASK]))
    vi.mocked(previewInvoice).mockResolvedValue(
      ok(preview({ payrollPeriodId: "pp-oct", payrollPeriodName: "October 2026" }))
    )
    vi.mocked(createInvoice).mockResolvedValue(ok({ id: "inv-1" } as never))
    openDialog()

    expect(await screen.findByRole("combobox", { name: "Payroll period" })).toHaveTextContent("October 2026")
    await waitFor(() => expect(getUnbilledTasks).toHaveBeenCalledWith("ws-1", 7, "pp-oct"))
    expect((await totalsRow("This invoice bills")).getByText("October 2026")).toBeInTheDocument()
    expect(vi.mocked(previewInvoice).mock.lastCall?.[1].payrollPeriodId).toBe("pp-oct")

    fireEvent.click(screen.getByRole("button", { name: "Create invoice" }))
    await waitFor(() => expect(createInvoice).toHaveBeenCalled())
    expect(vi.mocked(createInvoice).mock.lastCall?.[1].payrollPeriodId).toBe("pp-oct")
  })

  it("All periods lists every unbilled task with its period, and sends no period", async () => {
    vi.mocked(getUnbilledTasks).mockImplementation(async (_ws, _client, periodId) =>
      ok(periodId === undefined ? [OCT_TASK, SEP_TASK] : [OCT_TASK])
    )
    vi.mocked(previewInvoice).mockResolvedValue(ok(preview({ subtotalAmount: 400, totalDue: 400 })))
    openDialog()

    await pickPeriod("All periods")
    expect(await screen.findByText("Teaser")).toBeInTheDocument()
    expect(getUnbilledTasks).toHaveBeenLastCalledWith("ws-1", 7, undefined)
    expect(screen.getByText("Teaser").parentElement).toHaveTextContent("September 2026")
    // Tasks of several periods: the server stamps none, and the dialog says so.
    expect((await totalsRow("This invoice bills")).getByText("No single payroll period")).toBeInTheDocument()
    await waitFor(() => expect(vi.mocked(previewInvoice).mock.lastCall?.[1].taskIds).toEqual(["t-1", "t-2"]))
    expect(vi.mocked(previewInvoice).mock.lastCall?.[1].payrollPeriodId).toBeUndefined()
  })

  it("Without a period reads the tasks without one (periodId=none) and sends no period", async () => {
    vi.mocked(getUnbilledTasks).mockImplementation(async (_ws, _client, periodId) =>
      ok(periodId === "none" ? [] : [OCT_TASK])
    )
    openDialog()

    await pickPeriod("Without a period")
    expect(await screen.findByText("Nothing left to invoice for Northwind without a period.")).toBeInTheDocument()
    expect(getUnbilledTasks).toHaveBeenLastCalledWith("ws-1", 7, "none")
  })

  it("closed periods can be billed too", async () => {
    vi.mocked(getUnbilledTasks).mockResolvedValue(ok([]))
    openDialog()
    await pickPeriod(/August 2026/)
    await waitFor(() => expect(getUnbilledTasks).toHaveBeenLastCalledWith("ws-1", 7, "pp-aug"))
    expect(await screen.findByText("Nothing left to invoice for Northwind in August 2026.")).toBeInTheDocument()
  })

  it("with no open period, starts on every period", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(
      okResponse(testPeriodList({ periods: [SEP_2026, AUG_2026], defaultPeriodId: null }))
    )
    openDialog()
    expect(await screen.findByRole("combobox", { name: "Payroll period" })).toHaveTextContent("All periods")
    await waitFor(() => expect(getUnbilledTasks).toHaveBeenCalledWith("ws-1", 7, undefined))
  })

  it("1608 on create: says so in English and reads the period's list again", async () => {
    vi.mocked(getUnbilledTasks).mockResolvedValueOnce(ok([OCT_TASK])).mockResolvedValueOnce(ok([]))
    vi.mocked(previewInvoice).mockResolvedValue(
      ok(preview({ payrollPeriodId: "pp-oct", payrollPeriodName: "October 2026" }))
    )
    vi.mocked(createInvoice).mockRejectedValue(new ApiError(400, "QA-backend-text-1608", 1608))
    openDialog()

    await totalsRow("Total due")
    fireEvent.click(screen.getByRole("button", { name: "Create invoice" }))

    expect(
      await screen.findByText(
        "Some of these tasks moved to another payroll period, so they were taken off the list. Check the total and try again."
      )
    ).toBeInTheDocument()
    expect(getUnbilledTasks).toHaveBeenLastCalledWith("ws-1", 7, "pp-oct")
    expect(screen.queryByText("QA-backend-text-1608")).not.toBeInTheDocument()
  })

  it("a deleted period (1603) is worded in English, and another one can be picked", async () => {
    vi.mocked(getUnbilledTasks).mockImplementation(async (_ws, _client, periodId) => {
      if (periodId === "pp-oct") throw new ApiError(404, "QA-backend-text-1603", 1603)
      return ok([OCT_TASK])
    })
    openDialog()
    expect(
      await screen.findByText("This payroll period wasn't found in this workspace. Reload and pick another one.")
    ).toBeInTheDocument()
    await pickPeriod("All periods")
    expect(await screen.findByText("Launch video")).toBeInTheDocument()
  })

  it("invoicePeriodFilter: the pick, else the newest open period, else every period; waits for the list", () => {
    const loaded = { loaded: true, error: null, defaultPeriodId: "pp-oct" }
    expect(invoicePeriodFilter("pp-sep", loaded)).toBe("pp-sep")
    expect(invoicePeriodFilter(null, loaded)).toBe("pp-oct")
    expect(invoicePeriodFilter(null, { ...loaded, defaultPeriodId: null })).toBe("all")
    expect(invoicePeriodFilter(null, { loaded: false, error: null, defaultPeriodId: null })).toBeNull()
    expect(invoicePeriodFilter(null, { loaded: false, error: "x", defaultPeriodId: null })).toBe("all")
  })
})
