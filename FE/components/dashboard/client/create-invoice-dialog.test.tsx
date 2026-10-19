import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { InvoicePreviewResponse, UnbilledTaskResponse } from "@/lib/api"
import {
  ApiError,
  createInvoice,
  getBillingProfiles,
  getCurrentUser,
  getUnbilledTasks,
  listPayrollPeriods,
  previewInvoice,
} from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { CLIENT as EDITOR_CLIENT, PROFILE, createdInvoice, fakePreview, ok } from "@/lib/test-fixtures/invoice-editor"
import { AUG_2026, emptyPeriodList, okResponse, testPeriodList, SEP_2026 } from "@/lib/test-fixtures/payroll-periods"
import { CreateInvoiceDialog, depositCapNote, invoiceErrorMessage, invoicePeriodFilter } from "./create-invoice-dialog"
import { COPY } from "./invoice-editor/invoice-copy"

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
    getCurrentUser: vi.fn(),
  }
})

const CLIENT = { ...EDITOR_CLIENT, subsidiaries: null }

const TASK: UnbilledTaskResponse = {
  id: "t-1",
  title: "Launch video",
  clientId: 7,
  jobPriceUSD: 300,
  payrollPeriodId: null,
  payrollPeriodName: null,
}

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
  localStorage.clear()
  // A workspace without any payroll period unless a test says otherwise: no period picker, every unbilled task.
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(emptyPeriodList()))
  vi.mocked(getUnbilledTasks).mockReset().mockResolvedValue(ok([TASK]))
  vi.mocked(getBillingProfiles).mockReset().mockResolvedValue(ok([PROFILE]))
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(ok({ id: "u-1" } as never))
  vi.mocked(previewInvoice).mockReset().mockImplementation(async (_ws, body) => ok(fakePreview(body)))
  vi.mocked(createInvoice).mockReset().mockImplementation(async (_ws, body) => ok(createdInvoice(body)))
})

function openDialog() {
  render(<CreateInvoiceDialog open onOpenChange={() => {}} client={CLIENT} workspaceId="ws-1" onCreated={() => {}} />)
}

const sheet = () => screen.getByRole("region", { name: COPY.aPaperEdit })
const row = (name: string) => sheet().querySelector(`[data-row="${name}"]`) as HTMLElement | null
const primary = () => screen.getByRole("button", { name: /^(Create invoice|Create & send)/ })

async function checked() {
  await waitFor(() => expect(screen.getByText(COPY.checked)).toBeInTheDocument(), { timeout: 4000 })
}

async function useDeposit(amount: string) {
  fireEvent.click(await screen.findByRole("switch", { name: COPY.useDeposit }))
  const input = await screen.findByRole("textbox", { name: COPY.depositAmount })
  act(() => input.focus())
  fireEvent.change(input, { target: { value: amount } })
  act(() => input.blur())
}

describe("CreateInvoiceDialog totals (QA VQ-01)", () => {
  it("shows the deposit the server will use and its net total — the deposit is not subtracted twice", async () => {
    openDialog()
    await checked()
    await useDeposit("50")
    await waitFor(() => expect(within(row("deposit")!).getByText("-$50.00")).toBeInTheDocument(), { timeout: 4000 })
    await checked()
    expect(within(row("totalDue")!).getByText("$250.00")).toBeInTheDocument()
    expect(within(row("subtotal")!).getByText("$300.00")).toBeInTheDocument()
    expect(screen.queryByText(/covers the whole invoice|left in the deposit balance/)).not.toBeInTheDocument()
    expect(vi.mocked(previewInvoice).mock.lastCall?.[1].requestedDepositDeduction).toBe(50)
  })

  it("uses the server's capped deposit, not the amount typed, when that is more than the invoice", async () => {
    openDialog()
    await checked()
    await useDeposit("500")
    await waitFor(() => expect(within(row("deposit")!).getByText("-$300.00")).toBeInTheDocument(), { timeout: 4000 })
    await checked()
    expect(within(row("totalDue")!).getByText("$0.00")).toBeInTheDocument()
    expect(screen.queryByText("-$500.00")).not.toBeInTheDocument()
    expect(screen.getByText("The deposit covers the whole invoice, so only $300 of it is used.")).toBeInTheDocument()
  })

  it("leaves the deposit line out when none will be used", async () => {
    openDialog()
    await checked()
    expect(within(row("totalDue")!).getByText("$300.00")).toBeInTheDocument()
    expect(row("deposit")).toBeNull()
  })
})

describe("CreateInvoiceDialog — a task that can't be billed any more (QA VQ-06)", () => {
  const CANCELLED_TASK: UnbilledTaskResponse = { ...TASK, id: "t-2", title: "Cancelled cut", jobPriceUSD: 200 }
  const NOT_BILLABLE = new ApiError(400, "Task đã huỷ hoặc đã lưu trữ, không thể lập hoá đơn", 1602)
  const NOTICE =
    "A task was cancelled or archived since this list loaded, so it was taken off. Check the total and try again."

  it("re-reads the unbilled tasks when the preview answers 1602, and totals what is left", async () => {
    vi.mocked(getUnbilledTasks)
      .mockResolvedValueOnce(ok([TASK, CANCELLED_TASK]))
      .mockResolvedValueOnce(ok([TASK]))
    vi.mocked(previewInvoice).mockImplementation(async (_ws, body) => {
      if (body.taskIds.includes("t-2")) throw NOT_BILLABLE
      return ok(fakePreview(body))
    })
    openDialog()

    expect((await screen.findAllByText(COPY.N01[1602], {}, { timeout: 4000 })).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Task đã huỷ/)).not.toBeInTheDocument()
    expect(getUnbilledTasks).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(screen.queryByText("Cancelled cut")).not.toBeInTheDocument())
    await checked()
    expect(within(row("totalDue")!).getByText("$300.00")).toBeInTheDocument()
    expect(vi.mocked(previewInvoice).mock.lastCall?.[1].taskIds).toEqual(["t-1"])
  })

  it("re-reads the unbilled tasks when create answers 1602, instead of showing the backend's text", async () => {
    vi.mocked(getUnbilledTasks).mockResolvedValueOnce(ok([TASK])).mockResolvedValueOnce(ok([]))
    vi.mocked(createInvoice).mockRejectedValue(NOT_BILLABLE)
    openDialog()

    await checked()
    fireEvent.click(primary())

    expect((await screen.findAllByText(COPY.N01[1602], {}, { timeout: 4000 })).length).toBeGreaterThan(0)
    expect((await screen.findAllByText(/Nothing left to invoice for Northwind\./)).length).toBeGreaterThan(0)
    expect(getUnbilledTasks).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/Task đã huỷ/)).not.toBeInTheDocument()
  })

  it("never shows the backend's Vietnamese message for other failures", async () => {
    vi.mocked(createInvoice).mockRejectedValue(new ApiError(400, "Lỗi không xác định", 4242))
    openDialog()

    await checked()
    fireEvent.click(primary())

    expect((await screen.findAllByText("Couldn't create the invoice.", {}, { timeout: 4000 })).length).toBeGreaterThan(0)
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
    expect(invoiceErrorMessage(new ApiError(409, "trùng", 1629), "x")).toBe(COPY.V14)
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

  it("explains a cap at what the invoice is worth after discount and tax (V99)", () => {
    expect(
      depositCapNote(
        preview({ requestedDepositDeduction: 400, expectedDepositDeduction: 324, amountBeforeDeposit: 324, totalDue: 0 })
      )
    ).toBe("The deposit covers the whole invoice, so only $324 of it is used.")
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
    openDialog()

    expect(await screen.findByRole("combobox", { name: "Payroll period" })).toHaveTextContent("October 2026")
    await waitFor(() => expect(getUnbilledTasks).toHaveBeenCalledWith("ws-1", 7, "pp-oct"))
    await checked()
    expect(screen.getByText(COPY.bills).parentElement).toHaveTextContent("October 2026")
    expect(vi.mocked(previewInvoice).mock.lastCall?.[1].payrollPeriodId).toBe("pp-oct")

    fireEvent.click(primary())
    await waitFor(() => expect(createInvoice).toHaveBeenCalled(), { timeout: 4000 })
    expect(vi.mocked(createInvoice).mock.lastCall?.[1].payrollPeriodId).toBe("pp-oct")
  })

  it("All periods lists every unbilled task with its period, and sends no period", async () => {
    vi.mocked(getUnbilledTasks).mockImplementation(async (_ws, _client, periodId) =>
      ok(periodId === undefined ? [OCT_TASK, SEP_TASK] : [OCT_TASK])
    )
    openDialog()

    await pickPeriod("All periods")
    // The panel's row (the paper's line and task chip say "Teaser" too).
    const panel = screen.getByRole("complementary", { name: COPY.aPanel })
    const panelTask = await within(panel).findByText("Teaser", { selector: "span" }, { timeout: 4000 })
    expect(getUnbilledTasks).toHaveBeenLastCalledWith("ws-1", 7, undefined)
    expect(panelTask.parentElement).toHaveTextContent("September 2026")
    await waitFor(() => expect(vi.mocked(previewInvoice).mock.lastCall?.[1].taskIds).toEqual(["t-1", "t-2"]), {
      timeout: 4000,
    })
    expect(vi.mocked(previewInvoice).mock.lastCall?.[1].payrollPeriodId).toBeUndefined()
    // Tasks of several periods: the server stamps none, and the editor says so.
    await checked()
    expect(screen.getByText(COPY.bills).parentElement).toHaveTextContent(COPY.noSinglePeriod)
  })

  it("Without a period reads the tasks without one (periodId=none) and sends no period", async () => {
    vi.mocked(getUnbilledTasks).mockImplementation(async (_ws, _client, periodId) =>
      ok(periodId === "none" ? [] : [OCT_TASK])
    )
    openDialog()

    await pickPeriod("Without a period")
    expect(
      (await screen.findAllByText(/Nothing left to invoice for Northwind without a period\./, {}, { timeout: 4000 })).length
    ).toBeGreaterThan(0)
    expect(getUnbilledTasks).toHaveBeenLastCalledWith("ws-1", 7, "none")
  })

  it("closed periods can be billed too", async () => {
    vi.mocked(getUnbilledTasks).mockResolvedValue(ok([]))
    openDialog()
    await pickPeriod(/August 2026/)
    await waitFor(() => expect(getUnbilledTasks).toHaveBeenLastCalledWith("ws-1", 7, "pp-aug"))
    expect(
      (await screen.findAllByText(/Nothing left to invoice for Northwind in August 2026\./, {}, { timeout: 4000 })).length
    ).toBeGreaterThan(0)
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
    vi.mocked(createInvoice).mockRejectedValue(new ApiError(400, "QA-backend-text-1608", 1608))
    openDialog()

    await checked()
    fireEvent.click(primary())

    expect((await screen.findAllByText(COPY.N01[1608], {}, { timeout: 4000 })).length).toBeGreaterThan(0)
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
      await screen.findByText(
        "This payroll period wasn't found in this workspace. Reload and pick another one.",
        {},
        { timeout: 4000 }
      )
    ).toBeInTheDocument()
    await pickPeriod("All periods")
    expect(await screen.findByRole("textbox", { name: "Line 1 description" }, { timeout: 4000 })).toHaveValue(
      "Launch video"
    )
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
