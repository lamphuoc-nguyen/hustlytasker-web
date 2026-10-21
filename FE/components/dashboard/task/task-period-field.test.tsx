import { useState } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { listPayrollPeriods, setTaskPayrollPeriod } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import {
  emptyPeriodList,
  okResponse,
  testPeriod,
  testPeriodList,
  OCT_2026,
  SEP_2026,
  AUG_2026,
} from "@/lib/test-fixtures/payroll-periods"
import ReviewInstructions from "@/components/dashboard/review/review-instructions"
import TaskPeriodField, {
  CLOSED_PERIOD_HINT,
  LOCKED_PERIOD_HINT,
  NO_PERIOD_HINT,
} from "@/components/dashboard/task/task-period-field"

vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ byId: new Map() }) }))
vi.mock("@/lib/api/tasks", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api/tasks")>()), getTaskColumns: vi.fn(async () => ({ data: { columns: [], values: [] }, code: 200, message: "OK" })) }))
vi.mock("@/lib/api/tags", () => ({ getMyTags: vi.fn(async () => ({ data: [] })), getTaskTags: vi.fn(async () => ({ data: [] })), setTaskTags: vi.fn() }))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    listPayrollPeriods: vi.fn(),
    setTaskPayrollPeriod: vi.fn(),
    createPayrollPeriod: vi.fn(),
    updateTask: vi.fn(),
    getTask: vi.fn(),
  }
})

const NOV = testPeriod("pp-nov", "OPEN", "November 2026")

function task(overrides: Partial<TaskResponse> = {}): TaskResponse {
  return {
    id: "task-1",
    title: "QA task",
    version: 3,
    workspaceId: "ws-1",
    managerId: null,
    payrollPeriodId: "pp-oct",
    assigneeId: "u-editor",
    notesEn: null,
    notesVi: null,
    references: null,
    resources: null,
    fileLink: null,
    collectFilesLink: null,
    ...overrides,
  } as TaskResponse
}

function Harness({
  initial,
  canEdit = true,
  canCreatePeriod = false,
}: {
  initial: TaskResponse
  canEdit?: boolean
  canCreatePeriod?: boolean
}) {
  const [current, setCurrent] = useState(initial)
  return (
    <>
      <TaskPeriodField task={current} canEdit={canEdit} canCreatePeriod={canCreatePeriod} onTaskSaved={setCurrent} />
      <output data-testid="version">{current.version}</output>
    </>
  )
}

async function openPicker() {
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Payroll period" })).toBeEnabled())
  fireEvent.click(screen.getByRole("combobox", { name: "Payroll period" }))
  return screen.findByRole("listbox")
}

function choose(list: HTMLElement, name: string | RegExp) {
  const option = within(list).getByRole("option", { name })
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset()
  vi.mocked(setTaskPayrollPeriod).mockReset()
  vi.mocked(listPayrollPeriods).mockResolvedValue(
    okResponse(testPeriodList({ periods: [NOV, OCT_2026, SEP_2026, AUG_2026], defaultPeriodId: "pp-nov" })),
  )
})

describe("TaskPeriodField", () => {
  it("editors read the period's name and status, with no picker", async () => {
    render(<Harness initial={task()} canEdit={false} />)
    const section = screen.getByRole("region", { name: "Period" })
    expect(await within(section).findByText("October 2026")).toBeInTheDocument()
    expect(within(section).getByText("Open")).toBeInTheDocument()
    expect(within(section).queryByRole("combobox")).not.toBeInTheDocument()
  })

  it("editors see \"No period\" on a task without one", async () => {
    render(<Harness initial={task({ payrollPeriodId: null })} canEdit={false} />)
    const section = screen.getByRole("region", { name: "Period" })
    expect(within(section).getByText("No period")).toBeInTheDocument()
    expect(within(section).queryByText(NO_PERIOD_HINT)).not.toBeInTheDocument()
  })

  it("admins pick among the open periods only", async () => {
    render(<Harness initial={task()} />)
    const list = await openPicker()
    expect(within(list).getByRole("option", { name: /November 2026/ })).toBeInTheDocument()
    expect(within(list).getByRole("option", { name: /October 2026/ })).toBeInTheDocument()
    expect(within(list).queryByRole("option", { name: /September 2026/ })).not.toBeInTheDocument()
    expect(within(list).queryByRole("option", { name: /August 2026/ })).not.toBeInTheDocument()
  })

  it("moves the task with its version and keeps the returned copy", async () => {
    vi.mocked(setTaskPayrollPeriod).mockResolvedValue(okResponse(task({ payrollPeriodId: "pp-nov", version: 4 })))
    render(<Harness initial={task()} />)

    choose(await openPicker(), /November 2026/)

    await waitFor(() => expect(setTaskPayrollPeriod).toHaveBeenCalledWith("task-1", "pp-nov", 3))
    await waitFor(() => expect(screen.getByTestId("version")).toHaveTextContent("4"))
    expect(screen.getByRole("combobox", { name: "Payroll period" })).toHaveTextContent("November 2026")
    // The counts of both periods changed: the shared list is read again.
    await waitFor(() => expect(listPayrollPeriods).toHaveBeenCalledTimes(2))
  })

  it("picking the current period again sends nothing", async () => {
    render(<Harness initial={task()} />)
    choose(await openPicker(), /October 2026/)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(setTaskPayrollPeriod).not.toHaveBeenCalled()
  })

  it("explains 1604 in English, never the server's text", async () => {
    vi.mocked(setTaskPayrollPeriod).mockRejectedValue(new ApiError(400, "Kỳ lương không mở", 1604))
    render(<Harness initial={task()} />)

    choose(await openPicker(), /November 2026/)

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A task can only move into an open payroll period, and never out of a locked one or out of a closed one that paid it.",
    )
    expect(screen.queryByText(/Kỳ lương/)).not.toBeInTheDocument()
    expect(screen.getByTestId("version")).toHaveTextContent("3")
  })

  it("explains 1126 for a caller who isn't an owner or admin", async () => {
    vi.mocked(setTaskPayrollPeriod).mockRejectedValue(new ApiError(403, "Không có quyền", 1126))
    render(<Harness initial={task()} />)
    choose(await openPicker(), /November 2026/)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Only the folder's Owners and Supervisors can change a task's period.",
    )
  })

  it("a task in a locked period stays there, with the reason", async () => {
    render(<Harness initial={task({ payrollPeriodId: "pp-sep" })} />)
    const section = screen.getByRole("region", { name: "Period" })
    expect(await within(section).findByText("September 2026")).toBeInTheDocument()
    expect(within(section).getByText(LOCKED_PERIOD_HINT)).toBeInTheDocument()
    expect(within(section).queryByRole("combobox")).not.toBeInTheDocument()
  })

  it("a task in a closed period: the reason, and (round D) admins may still try a move — the server decides", async () => {
    render(<Harness initial={task({ payrollPeriodId: "pp-aug" })} />)
    expect(await screen.findByText(CLOSED_PERIOD_HINT)).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Payroll period" })).toBeInTheDocument()
  })

  it("round E: a task on a client invoice moves like any other (the invoice keeps its own period)", async () => {
    const invoiced = task({ invoiceStatus: "INVOICED" })
    vi.mocked(setTaskPayrollPeriod).mockResolvedValue(
      okResponse(task({ invoiceStatus: "INVOICED", payrollPeriodId: "pp-nov", version: 4 })),
    )
    render(<Harness initial={invoiced} />)
    choose(await openPicker(), /November 2026/)
    await waitFor(() => expect(setTaskPayrollPeriod).toHaveBeenCalledWith("task-1", "pp-nov", 3))
    await waitFor(() => expect(screen.getByTestId("version")).toHaveTextContent("4"))
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.queryByText(/invoice/i)).not.toBeInTheDocument()
  })

  it("a task without a period invites the admin to pick one", async () => {
    render(<Harness initial={task({ payrollPeriodId: null })} />)
    expect(await screen.findByText(NO_PERIOD_HINT)).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Payroll period" })).toHaveTextContent("No period")
  })

  it("never assumes a period exists: admins can create the first one", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    render(<Harness initial={task({ payrollPeriodId: null })} canCreatePeriod />)
    expect(await screen.findByText("No periods yet")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Create your first period" })).toBeInTheDocument()
    expect(screen.queryByText(NO_PERIOD_HINT)).not.toBeInTheDocument()
  })

  it("offers no Create period to a workspace admin who isn't a team admin (the server would refuse, 1102)", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    render(<Harness initial={task({ payrollPeriodId: null })} canCreatePeriod={false} />)
    expect(await screen.findByText("No periods yet")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Create your first period" })).not.toBeInTheDocument()
  })
})

describe("the Instructions panel does not duplicate table properties", () => {
  it("keeps notes without period, manager, pricing, or delivery fields", () => {
    render(<ReviewInstructions task={task({ managerId: "u-owner", notesEn: "<p>Review this edit carefully</p>", fileLink: "https://example.com/delivery" })} canEdit={false} onTaskSaved={() => {}} />)
    expect(screen.getByText("Review this edit carefully")).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Manager" })).not.toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Period" })).not.toBeInTheDocument()
    expect(screen.queryByText("Pricing")).not.toBeInTheDocument()
    expect(screen.queryByText("Delivery folder")).not.toBeInTheDocument()
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })
})
