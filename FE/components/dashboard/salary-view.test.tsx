import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import {
  createPayrollPeriod,
  deletePayrollPeriod,
  getBonusConfig,
  getPayrollDiscrepancies,
  getPayrollPeriodDetail,
  getProfileMembers,
  getWorkspaceMembers,
  listPayrollPeriods,
  lockPayrollPeriod,
  recordPayrollPayment,
} from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import {
  OCT_2026,
  SEP_2026,
  emptyPeriodList,
  okResponse,
  testPeriod,
  testPeriodList,
} from "@/lib/test-fixtures/payroll-periods"
import {
  testDetail,
  testDiscrepancy,
  testPayment,
  testPeriodInfo,
  testTaskWithoutPeriod,
} from "@/lib/test-fixtures/payroll-salary"
import { toast } from "@/components/ui/toast"
import SalaryView from "./salary-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    listPayrollPeriods: vi.fn(),
    createPayrollPeriod: vi.fn(),
    deletePayrollPeriod: vi.fn(),
    getPayrollPeriodDetail: vi.fn(),
    getPayrollDiscrepancies: vi.fn(),
    recordPayrollPayment: vi.fn(),
    lockPayrollPeriod: vi.fn(),
    getBonusConfig: vi.fn(),
    getWorkspaceMembers: vi.fn(),
    getProfileMembers: vi.fn(),
  }
})

const workspace = {
  profile: { id: "p-1", name: "Velox Studio", role: "OWNER" as string | null },
  workspaceRole: "OWNER" as string,
  moneyMode: "WORKSPACE",
}

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: workspace.profile,
    workspaceId: "ws-1",
    workspaceRole: workspace.workspaceRole,
    access: { permissions: { VIEW_MONEY: { mode: workspace.moneyMode, clientIds: [] } } },
    workspaces: [],
    loading: false,
    error: null,
    reload: () => {},
  }),
}))

let toastAdd: ReturnType<typeof vi.spyOn>

const OPEN_DETAIL = testDetail({
  period: testPeriodInfo({ id: "pp-oct", name: "October 2026", status: "OPEN", lockedAt: null }),
  source: "LIVE",
  totals: { editorCount: 2, base: 17000000, bonus: 0, total: 17000000, paid: 0, paidCount: 0, unpaidCount: 2 },
  tasksWithoutPeriodCount: 1,
  tasksWithoutPeriod: [testTaskWithoutPeriod()],
})

beforeEach(() => {
  resetPayrollPeriodsCache()
  workspace.profile = { id: "p-1", name: "Velox Studio", role: "OWNER" }
  workspace.workspaceRole = "OWNER"
  workspace.moneyMode = "WORKSPACE"
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(createPayrollPeriod).mockReset()
  vi.mocked(deletePayrollPeriod).mockReset()
  vi.mocked(getPayrollPeriodDetail)
    .mockReset()
    .mockImplementation(async (_ws, periodId) => okResponse(periodId === "pp-oct" ? OPEN_DETAIL : testDetail()))
  vi.mocked(getPayrollDiscrepancies).mockReset()
  vi.mocked(recordPayrollPayment).mockReset()
  vi.mocked(lockPayrollPeriod).mockReset()
  vi.mocked(getBonusConfig)
    .mockReset()
    .mockResolvedValue(okResponse({ profileId: "p-1", maxTiers: 10, tiers: [{ rank: 1, enabled: true, percent: 10 }] }))
  vi.mocked(getWorkspaceMembers).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getProfileMembers).mockReset().mockResolvedValue(okResponse([]))
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

async function pickPeriod(name: RegExp) {
  fireEvent.click(screen.getByRole("combobox", { name: "Payroll period" }))
  const option = within(await screen.findByRole("listbox")).getByRole("option", { name })
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

describe("SalaryView", () => {
  it("opens on the newest open period with its live figures", async () => {
    render(<SalaryView />)

    expect(screen.getByRole("heading", { name: "Salary" })).toBeInTheDocument()
    expect(await screen.findByText("October 2026 · Payroll period")).toBeInTheDocument()
    await waitFor(() => expect(getPayrollPeriodDetail).toHaveBeenCalledWith("ws-1", "pp-oct"))
    expect(await screen.findByText("Base salaries")).toBeInTheDocument()
    expect(screen.getByText("17.000.000 đ")).toBeInTheDocument()
    expect(screen.getByText(/Live figures from this period's tasks/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Calculate bonuses" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: /Tasks without a period/ })).toBeInTheDocument()
    expect(await screen.findByRole("heading", { name: "Bonus tiers" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Record payment for An Nguyen" })).toBeDisabled()
  })

  it("switches to a locked period, with its changes after lock", async () => {
    vi.mocked(getPayrollPeriodDetail).mockImplementation(async (_ws, periodId) =>
      okResponse(periodId === "pp-oct" ? OPEN_DETAIL : testDetail({ discrepancyCount: 1 }))
    )
    vi.mocked(getPayrollDiscrepancies).mockResolvedValue(
      okResponse({ payrollPeriodId: "pp-sep", periodName: "September 2026", periodStatus: "LOCKED", count: 1, discrepancies: [testDiscrepancy()] })
    )
    render(<SalaryView />)
    await screen.findByText("Calculate bonuses")

    await pickPeriod(/September 2026/)
    await waitFor(() => expect(getPayrollPeriodDetail).toHaveBeenCalledWith("ws-1", "pp-sep"))
    expect(await screen.findByRole("button", { name: "Close period" })).toBeInTheDocument()
    expect(screen.getByText("September 2026 · Payroll period")).toBeInTheDocument()
    expect(await screen.findByRole("link", { name: "Brand film" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Record payment for An Nguyen" })).toBeEnabled()
  })

  it("records a payment, reads the period again and puts focus on the row's new button", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(
      okResponse(testPeriodList({ periods: [SEP_2026], defaultPeriodId: null }))
    )
    const paidAn = testDetail({
      editors: testDetail().editors.map((e) =>
        e.userId === "u-an" ? { ...e, paymentStatus: "PAID" as const, payment: testPayment(), payments: [testPayment()] } : e
      ),
    })
    vi.mocked(getPayrollPeriodDetail)
      .mockResolvedValueOnce(okResponse(testDetail()))
      .mockResolvedValue(okResponse(paidAn))
    vi.mocked(recordPayrollPayment).mockResolvedValue(okResponse(testPayment()))
    render(<SalaryView />)

    fireEvent.click(await screen.findByRole("button", { name: "Record payment for An Nguyen" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }))

    await waitFor(() => expect(recordPayrollPayment).toHaveBeenCalledWith("ws-1", "pp-sep", { userId: "u-an" }))
    await waitFor(() => expect(getPayrollPeriodDetail).toHaveBeenCalledTimes(2))
    const paid = await screen.findByRole("button", { name: "Paid: options for An Nguyen" })
    await waitFor(() => expect(paid).toHaveFocus())
  })

  it("stays on the period it shows when a Lock, or a period created from the Close dialog, changes the default", async () => {
    const sepOpen = testPeriod("pp-sep", "OPEN", "September 2026")
    const octLocked = { ...OCT_2026, status: "LOCKED" as const }
    const nov = testPeriod("pp-nov", "OPEN", "November 2026")
    let serverList = testPeriodList({ periods: [OCT_2026, sepOpen], defaultPeriodId: "pp-oct" })
    let octDetail = OPEN_DETAIL
    vi.mocked(listPayrollPeriods).mockImplementation(async () => okResponse(serverList))
    vi.mocked(getPayrollPeriodDetail).mockImplementation(async (_ws, periodId) =>
      okResponse(periodId === "pp-oct" ? octDetail : testDetail())
    )
    vi.mocked(lockPayrollPeriod).mockResolvedValue(
      okResponse({ period: octLocked, snapshotTaskCount: 3, editors: [], bonuses: [] })
    )
    vi.mocked(createPayrollPeriod).mockResolvedValue(okResponse(nov))
    render(<SalaryView />)
    expect(await screen.findByText("October 2026 · Payroll period")).toBeInTheDocument()

    // Lock October: the newest OPEN period (the list's default) becomes September — the page stays on October.
    serverList = testPeriodList({ periods: [octLocked, sepOpen], defaultPeriodId: "pp-sep" })
    octDetail = testDetail({
      period: testPeriodInfo({ id: "pp-oct", name: "October 2026", status: "LOCKED" }),
      unfinishedTaskCount: 2,
    })
    fireEvent.click(await screen.findByRole("button", { name: "Calculate bonuses" }))
    const lockDialog = await screen.findByRole("dialog")
    fireEvent.click(within(lockDialog).getByRole("button", { name: "Calculate bonuses" }))
    await waitFor(() => expect(lockPayrollPeriod).toHaveBeenCalledWith("ws-1", "pp-oct"))
    fireEvent.click(await screen.findByRole("button", { name: "Close period" }))
    expect(screen.getByText("October 2026 · Payroll period")).toBeInTheDocument()
    expect(getPayrollPeriodDetail).not.toHaveBeenCalledWith("ws-1", "pp-sep")

    // Create a period from the Close dialog: it becomes the default, yet the page and the dialog stay put.
    const closeDialog = await screen.findByRole("dialog", { name: "Close October 2026?" })
    const target = within(closeDialog).getByRole("combobox", { name: "Move the 2 unfinished tasks to" })
    await waitFor(() => expect(target).toHaveTextContent("September 2026"))
    serverList = testPeriodList({ periods: [nov, octLocked, sepOpen], defaultPeriodId: "pp-nov" })
    fireEvent.click(target)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: "Create period" })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
    const createDialog = await screen.findByRole("dialog", { name: "Create period" })
    expect(within(createDialog).getByLabelText("Name")).toHaveValue("November 2026")
    fireEvent.click(within(createDialog).getByRole("button", { name: "Create period" }))

    await waitFor(() => expect(createPayrollPeriod).toHaveBeenCalledWith("ws-1", { name: "November 2026" }))
    await waitFor(() => expect(target).toHaveTextContent("November 2026"))
    expect(screen.getByRole("dialog", { name: "Close October 2026?" })).toBeInTheDocument()
    expect(screen.getByText("October 2026 · Payroll period")).toBeInTheDocument()
    expect(getPayrollPeriodDetail).not.toHaveBeenCalledWith("ws-1", "pp-nov")
  })

  it("offers to create the first period when the workspace has none", async () => {
    vi.mocked(listPayrollPeriods)
      .mockResolvedValueOnce(okResponse({ ...emptyPeriodList(), tasksWithoutPeriodCount: 3 }))
      .mockResolvedValue(okResponse(testPeriodList({ periods: [OCT_2026] })))
    vi.mocked(createPayrollPeriod).mockResolvedValue(okResponse(OCT_2026))
    render(<SalaryView />)

    expect(await screen.findByRole("heading", { name: "No payroll period yet" })).toBeInTheDocument()
    // The count stays printed; what periods are (and what happens to the waiting tasks) is the title's tip.
    expect(screen.getByText("3 tasks are waiting for a period.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About payroll periods" })).toHaveAccessibleDescription(
      "Pay, bonuses and invoices are grouped by payroll period. Periods are created by hand: once one is open, new tasks go into it. You can assign the tasks waiting for a period here once the period exists."
    )
    expect(screen.getByText(/Pay, bonuses and invoices are grouped by payroll period/)).not.toBeVisible()
    expect(getPayrollPeriodDetail).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Create your first period" }))
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByLabelText("Name")).toHaveValue("October 2026")
    fireEvent.click(within(dialog).getByRole("button", { name: "Create period" }))

    await waitFor(() => expect(createPayrollPeriod).toHaveBeenCalledWith("ws-1", { name: "October 2026" }))
    await waitFor(() => expect(getPayrollPeriodDetail).toHaveBeenCalledWith("ws-1", "pp-oct"))
    // The empty state (and its dialog) is gone: focus lands on the period picker that replaced it.
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Payroll period" })).toHaveFocus())
  })

  it("puts focus on Create your first period once the last period is deleted", async () => {
    vi.mocked(listPayrollPeriods)
      .mockResolvedValueOnce(okResponse(testPeriodList({ periods: [OCT_2026] })))
      .mockResolvedValue(okResponse(emptyPeriodList()))
    vi.mocked(deletePayrollPeriod).mockResolvedValue({ code: 200, message: "Success", data: null })
    render(<SalaryView />)
    expect(await screen.findByText("October 2026 · Payroll period")).toBeInTheDocument()

    fireEvent.click(await screen.findByRole("button", { name: "Period options" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete period" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete period" }))

    await waitFor(() => expect(deletePayrollPeriod).toHaveBeenCalledWith("ws-1", "pp-oct"))
    const create = await screen.findByRole("button", { name: "Create your first period" })
    await waitFor(() => expect(create).toHaveFocus())
  })

  it("tells someone who isn't a workspace admin to ask for the first period", async () => {
    workspace.workspaceRole = "MEMBER"
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    render(<SalaryView />)
    expect(await screen.findByText("Ask an Owner or Supervisor of this folder to create the first period.")).toBeVisible()
    // No task count for them (admins only), so the tip holds the one explanation.
    expect(screen.getByRole("button", { name: "About payroll periods" })).toHaveAccessibleDescription(
      "Pay, bonuses and invoices are grouped by payroll period. Periods are created by hand: once one is open, new tasks go into it."
    )
    expect(screen.queryByRole("button", { name: "Create your first period" })).not.toBeInTheDocument()
  })

  it("doesn't read payroll for someone who isn't a team admin", async () => {
    workspace.profile = { id: "p-1", name: "Velox Studio", role: "USER" }
    render(<SalaryView />)
    expect(await screen.findByText("Payroll is for the agency's Owners and Admins")).toBeInTheDocument()
    // What to do stays printed; where their own pay is waits behind the (?).
    expect(screen.getByText("Ask the agency Owner to make you an agency Admin if you need to see or record pay.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About payroll access" })).toHaveAccessibleDescription(
      "Your own pay is on your profile page under My pay."
    )
    expect(getPayrollPeriodDetail).not.toHaveBeenCalled()
  })

  it("removes cached payroll immediately when workspace money access is revoked", async () => {
    const view = render(<SalaryView />)
    expect(await screen.findByText("Base salaries")).toBeInTheDocument()
    workspace.moneyMode = "OFF"
    view.rerender(<SalaryView />)
    expect(screen.getByRole("alert")).toHaveTextContent("Money access on the whole folder is required")
    expect(screen.queryByText("Base salaries")).not.toBeInTheDocument()
  })

  it("shows a failed read in English with a retry", async () => {
    vi.mocked(getPayrollPeriodDetail)
      .mockRejectedValueOnce(new ApiError(403, "Không có quyền", 1103))
      .mockResolvedValue(okResponse(OPEN_DETAIL))
    render(<SalaryView />)
    expect(await screen.findByText("You don't have access to this folder.")).toBeInTheDocument()
    expect(screen.queryByText("Không có quyền")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByText("Base salaries")).toBeInTheDocument()
  })

  it("shows the period list's failure with a retry", async () => {
    vi.mocked(listPayrollPeriods)
      .mockRejectedValueOnce(new ApiError(500, "Lỗi", 9999))
      .mockResolvedValue(okResponse(testPeriodList()))
    render(<SalaryView />)
    expect(await screen.findByText("Couldn't load the payroll periods.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByText("October 2026 · Payroll period")).toBeInTheDocument()
  })
})

/** Buttons painted with the lime fill (`bg-primary` is the Button default variant's fill). */
function limeButtons(root: ParentNode = document): HTMLButtonElement[] {
  return [...root.querySelectorAll("button")].filter((button) => button.className.split(/\s+/).includes("bg-primary"))
}

describe("SalaryView — lime discipline and who reads an adjustment's reason (WP3.F)", () => {
  it("open period: the payroll table holds no lime fill; Calculate bonuses is the period's lime step", async () => {
    render(<SalaryView />)
    const record = await screen.findByRole("button", { name: "Record payment for An Nguyen" })
    const table = record.closest("table")!
    expect(limeButtons(table)).toHaveLength(0)
    expect(screen.getByRole("button", { name: "Calculate bonuses" })).toHaveClass("bg-primary")
    // The payroll table and the period's header carry one lime fill between them. ("Assign period" in Tasks without a
    // period and "Save tiers" in Bonus tiers are lime in components this package doesn't own: reported, not changed.)
    const header = screen.getByRole("heading", { name: "Salary" }).closest("div")!.parentElement!
    expect(limeButtons(header).map((button) => button.textContent?.trim())).toEqual(["Calculate bonuses"])
  })

  it("locked period: Record payment is outline on every row and Close period is the lime step", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(testPeriodList({ periods: [SEP_2026], defaultPeriodId: null })))
    vi.mocked(getPayrollPeriodDetail).mockResolvedValue(okResponse(testDetail()))
    render(<SalaryView />)
    const record = await screen.findByRole("button", { name: "Record payment for An Nguyen" })
    expect(record).toBeEnabled()
    expect(record).not.toHaveClass("bg-primary")
    expect(limeButtons(record.closest("table")!)).toHaveLength(0)
    expect(await screen.findByRole("button", { name: "Close period" })).toHaveClass("bg-primary")
  })

  it("an adjustment from a member's row says, by the Reason field, that they will see the reason (O4)", async () => {
    render(<SalaryView />)
    fireEvent.click(await screen.findByRole("button", { name: "Show An Nguyen's breakdown" }))
    fireEvent.click(await screen.findByRole("button", { name: "Add adjustment" }))
    const dialog = await screen.findByRole("dialog", { name: "Add adjustment" })
    expect(within(dialog).getByText("An Nguyen will see this reason with their pay.")).toBeVisible()
  })

  it("an adjustment for someone who is no longer a member promises nothing", async () => {
    vi.mocked(getPayrollPeriodDetail).mockImplementation(async (_ws, periodId) =>
      okResponse(
        periodId === "pp-oct"
          ? { ...OPEN_DETAIL, editors: OPEN_DETAIL.editors.map((e) => (e.userId === "u-an" ? { ...e, member: false } : e)) }
          : testDetail()
      )
    )
    render(<SalaryView />)
    fireEvent.click(await screen.findByRole("button", { name: "Show An Nguyen's breakdown" }))
    fireEvent.click(await screen.findByRole("button", { name: "Add adjustment" }))
    const dialog = await screen.findByRole("dialog", { name: "Add adjustment" })
    expect(within(dialog).queryByText(/will see this reason/)).not.toBeInTheDocument()
  })

  it("paying the editor who completed a task after lock: the pre-filled reason doesn't name the other editor", async () => {
    const changed = testDiscrepancy({
      kinds: ["ASSIGNEE_CHANGED"],
      liveAssigneeId: "u-bao",
      liveAssigneeName: "Bao Le",
      liveCompleted: true,
      liveValue: 400000,
    })
    vi.mocked(getPayrollPeriodDetail).mockImplementation(async (_ws, periodId) =>
      okResponse(periodId === "pp-oct" ? OPEN_DETAIL : testDetail({ discrepancyCount: 1 }))
    )
    vi.mocked(getPayrollDiscrepancies).mockResolvedValue(
      okResponse({ payrollPeriodId: "pp-sep", periodName: "September 2026", periodStatus: "LOCKED", count: 1, discrepancies: [changed] })
    )
    vi.mocked(getWorkspaceMembers).mockResolvedValue(
      okResponse([{ id: "m-bao", userId: "u-bao", workspaceId: "ws-1", role: "MEMBER", joinedAt: "2026-01-01T00:00:00" }])
    )
    render(<SalaryView />)
    await screen.findByText("Calculate bonuses")
    await pickPeriod(/September 2026/)

    fireEvent.click(await screen.findByRole("button", { name: "Pay Bao Le for Brand film" }))
    const dialog = await screen.findByRole("dialog", { name: "Add adjustment" })
    const reason = within(dialog).getByLabelText("Reason")
    expect(reason).toHaveValue('Completed "Brand film" after September 2026 was locked')
    expect((reason as HTMLTextAreaElement).value).not.toContain("An Nguyen")
    // Only the manager reads the description, which still says whom the snapshot pays.
    expect(within(dialog).getByText(/snapshot pays to An Nguyen/)).toBeInTheDocument()
    // Bao Le is a member of the folder: the dialog says Bao Le will read the reason.
    expect(within(dialog).getByText("Bao Le will see this reason with their pay.")).toBeVisible()
  })
})
