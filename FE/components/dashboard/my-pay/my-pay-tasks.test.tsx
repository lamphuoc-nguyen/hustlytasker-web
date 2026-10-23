import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { getMyPayItems } from "@/lib/api/my-pay"
import type { MyPayItem, MyPayItemsResponse } from "@/lib/api/my-pay"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import MyPayTasks, { groupCountText, groupMyPayItems } from "./my-pay-tasks"

vi.mock("@/lib/api/my-pay", () => ({ getMyPayItems: vi.fn() }))

const openTask = vi.fn()
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ useOpenTask: () => openTask }))

function item(overrides: Partial<MyPayItem> = {}): MyPayItem {
  return {
    kind: "TASK",
    taskId: "t-1",
    title: "Teaser 15s",
    status: "Đang thực hiện",
    bucket: "IN_PROGRESS",
    brandName: "Brand A",
    projectName: "September campaign",
    valueVnd: 1000000,
    reason: null,
    deadline: null,
    ...overrides,
  }
}

const ITEMS: MyPayItem[] = [
  item(),
  item({ taskId: "t-2", title: "Reel 30s", status: "Đã nộp video (nội bộ)", valueVnd: 500000 }),
  item({ taskId: "t-3", title: "Late cut", status: "Quá hạn", bucket: "NOT_COUNTED_OVERDUE", valueVnd: 300000 }),
  item({ taskId: "t-4", title: "Launch film", status: "Hoàn tất", bucket: "APPROVED", valueVnd: 4000000, brandName: null, projectName: "Launch" }),
  item({
    kind: "ADJUSTMENT",
    taskId: null,
    title: "",
    status: null,
    bucket: "APPROVED",
    brandName: null,
    projectName: null,
    valueVnd: 250000,
    reason: "Extra round agreed with the client",
  }),
  item({
    kind: "ADJUSTMENT",
    taskId: null,
    title: "Launch film",
    status: null,
    bucket: "APPROVED",
    brandName: "Brand B",
    projectName: null,
    valueVnd: -150000,
    reason: "Value lowered after close",
  }),
]

function response(overrides: Partial<MyPayItemsResponse> = {}): MyPayItemsResponse {
  return {
    workspaceId: "ws-1",
    payrollPeriodId: "pp-oct",
    periodName: "October 2026",
    periodStatus: "OPEN",
    source: "LIVE",
    paid: false,
    payoutCurrency: "VND",
    items: ITEMS,
    ...overrides,
  }
}

function group(name: string): HTMLElement {
  return screen.getByRole("region", { name: "Tasks in this period" }).querySelector(
    `section[aria-labelledby="${screen.getByRole("heading", { name }).id}"]`
  ) as HTMLElement
}

beforeEach(() => {
  openTask.mockReset()
  vi.mocked(getMyPayItems).mockReset().mockResolvedValue(okResponse(response()))
})

describe("groupMyPayItems", () => {
  it("groups by bucket in the figures' order, leaves empty groups out, and sums each group's own pay", () => {
    const groups = groupMyPayItems(ITEMS)
    expect(groups.map((g) => [g.bucket, g.items.length, g.totalVnd])).toEqual([
      ["IN_PROGRESS", 2, 1500000],
      ["NOT_COUNTED_OVERDUE", 1, 300000],
      ["APPROVED", 3, 4100000],
    ])
    expect(groupCountText(groups[2])).toBe("1 task · 2 adjustments")
    expect(groupCountText(groups[1])).toBe("1 task")
    expect(groupMyPayItems(ITEMS.filter((i) => i.bucket === "APPROVED")).map((g) => g.bucket)).toEqual(["APPROVED"])
    expect(groupMyPayItems([])).toEqual([])
  })
})

describe("MyPayTasks", () => {
  it("lists the caller's own lines by group, with Brand › Project, the status in English and the own pay", async () => {
    render(<MyPayTasks workspaceId="ws-1" periodId={null} />)

    expect(await screen.findByRole("heading", { name: "In progress" })).toBeInTheDocument()
    expect(getMyPayItems).toHaveBeenCalledWith("ws-1", undefined)

    const progress = group("In progress")
    expect(within(progress).getByText("2 tasks · 1.500.000 đ")).toBeInTheDocument()
    expect(within(progress).getByRole("button", { name: "Teaser 15s" })).toBeInTheDocument()
    expect(within(progress).getByText("Brand A › September campaign · In progress")).toBeInTheDocument()
    expect(within(progress).getByText("Brand A › September campaign · Submitted for review")).toBeInTheDocument()
    expect(within(progress).getByText("1.000.000 đ")).toBeInTheDocument()

    const overdue = group("Not counted (Overdue)")
    expect(within(overdue).getByText("1 task · 300.000 đ")).toBeInTheDocument()
    expect(within(overdue).getByRole("button", { name: "About Not counted (Overdue)" })).toHaveAccessibleDescription(
      "Overdue tasks aren't counted in pending pay until a manager moves them back into the flow."
    )

    const approved = group("Approved")
    expect(within(approved).getByText("1 task · 2 adjustments · 4.100.000 đ")).toBeInTheDocument()
    expect(within(approved).getByText("Launch · Completed")).toBeInTheDocument()
    // No raw Vietnamese status code anywhere.
    expect(screen.queryByText(/Hoàn tất|Đang thực hiện|Quá hạn/)).not.toBeInTheDocument()
  })

  it("explains In progress without naming statuses: Assigned and Waiting-to-assign tasks count there too", async () => {
    vi.mocked(getMyPayItems).mockResolvedValue(
      okResponse(
        response({
          items: [
            item({ taskId: "t-a", title: "Not started", status: "Nhận task" }),
            item({ taskId: "t-w", title: "Back in the queue", status: "Đang đợi giao" }),
          ],
        })
      )
    )
    render(<MyPayTasks workspaceId="ws-1" periodId={null} />)
    await screen.findByRole("heading", { name: "In progress" })
    const progress = group("In progress")
    expect(within(progress).getByText("Brand A › September campaign · Assigned")).toBeInTheDocument()
    expect(within(progress).getByText("Brand A › September campaign · Waiting to assign")).toBeInTheDocument()
    const tip = within(progress).getByRole("button", { name: "About In progress" })
    expect(tip).toHaveAccessibleDescription("Your tasks of this period that aren't completed yet, except Overdue ones.")
    expect(tip).not.toHaveAccessibleDescription(/in progress or in review/)
  })

  it("lists adjustments with their sign and reason; only one tied to a task opens it", async () => {
    vi.mocked(getMyPayItems).mockResolvedValue(
      okResponse(
        response({
          items: [
            ...ITEMS,
            item({
              kind: "ADJUSTMENT",
              taskId: "t-9",
              title: "Teaser recut",
              status: null,
              bucket: "APPROVED",
              valueVnd: 100000,
              reason: "Made for this task after Lock",
            }),
          ],
        })
      )
    )
    render(<MyPayTasks workspaceId="ws-1" periodId="pp-oct" />)
    await screen.findByRole("heading", { name: "Approved" })
    expect(getMyPayItems).toHaveBeenCalledWith("ws-1", "pp-oct")

    const approved = group("Approved")
    expect(within(approved).getByText("+250.000 đ")).toBeInTheDocument()
    expect(within(approved).getByText("Reason: Extra round agreed with the client")).toBeInTheDocument()
    expect(within(approved).getByText("-150.000 đ")).toBeInTheDocument()
    expect(within(approved).getByText("Reason: Value lowered after close")).toBeInTheDocument()
    expect(within(approved).getByText("Adjustment · Brand B")).toBeInTheDocument()
    // Adjustments without a task are plain text (the untitled one is named "Adjustment"); the task row stays a link.
    expect(within(approved).getByText("Adjustment", { selector: "span.font-medium" }).tagName).toBe("SPAN")
    // The untitled one is named "Adjustment" once, not again on its second line.
    expect(within(approved).getAllByText("Adjustment")).toHaveLength(1)
    expect(within(approved).getAllByRole("button", { name: "Launch film" })).toHaveLength(1)
    // The adjustment made for a task opens that task.
    fireEvent.click(within(approved).getByRole("button", { name: "Teaser recut" }))
    expect(openTask).toHaveBeenCalledWith("t-9")
  })

  it("opens the task over the page from its title", async () => {
    render(<MyPayTasks workspaceId="ws-1" periodId={null} />)
    fireEvent.click(await screen.findByRole("button", { name: "Reel 30s" }))
    expect(openTask).toHaveBeenCalledWith("t-2")
  })

  it("renders only the contract's fields — no price, revenue, profit, rate or other person", async () => {
    const leaky = {
      ...item({ bucket: "APPROVED", status: "Hoàn tất" }),
      clientPrice: 7777777,
      jobPriceUSD: 4242,
      profitVND: 6666666,
      exchangeRate: 25400,
      assigneeName: "Someone Else",
    } as MyPayItem
    vi.mocked(getMyPayItems).mockResolvedValue(okResponse(response({ items: [leaky] })))
    const { container } = render(<MyPayTasks workspaceId="ws-1" periodId={null} />)
    await screen.findByRole("heading", { name: "Approved" })
    const text = container.textContent ?? ""
    for (const leaked of ["7.777.777", "7777777", "4242", "6.666.666", "25.400", "25400", "Someone Else"]) {
      expect(text).not.toContain(leaked)
    }
    expect(text).toContain("1.000.000 đ")
  })

  it("marks the Approved group Paid once the caller's payment is recorded", async () => {
    vi.mocked(getMyPayItems).mockResolvedValue(
      okResponse(response({ periodStatus: "CLOSED", source: "SNAPSHOT", paid: true, items: [item({ bucket: "APPROVED", status: "Hoàn tất" })] }))
    )
    render(<MyPayTasks workspaceId="ws-1" periodId="pp-aug" />)
    await screen.findByRole("heading", { name: "Approved" })
    expect(within(group("Approved")).getByText("Paid")).toBeInTheDocument()
  })

  it("says so when the period has nothing of the caller's yet", async () => {
    vi.mocked(getMyPayItems).mockResolvedValue(okResponse(response({ items: [] })))
    render(<MyPayTasks workspaceId="ws-1" periodId={null} />)
    expect(await screen.findByText("No tasks of yours in this period yet.")).toBeInTheDocument()
  })

  it.each(["LOCKED", "CLOSED"] as const)("drops the 'yet' for a %s period", async (periodStatus) => {
    vi.mocked(getMyPayItems).mockResolvedValue(okResponse(response({ periodStatus, source: "SNAPSHOT", items: [] })))
    render(<MyPayTasks workspaceId="ws-1" periodId="pp-sep" />)
    expect(await screen.findByText("No tasks of yours in this period.")).toBeInTheDocument()
    expect(screen.queryByText(/in this period yet/)).not.toBeInTheDocument()
  })

  it("says so when no period is open", async () => {
    vi.mocked(getMyPayItems).mockResolvedValue(
      okResponse(response({ payrollPeriodId: null, periodName: null, periodStatus: null, items: [] }))
    )
    render(<MyPayTasks workspaceId="ws-1" periodId={null} />)
    expect(await screen.findByText("No payroll period is open right now.")).toBeInTheDocument()
  })

  it("shows a generic error with Retry, then the list", async () => {
    vi.mocked(getMyPayItems)
      .mockRejectedValueOnce(new ApiError(404, "No static resource for user u-other", 404))
      .mockResolvedValue(okResponse(response()))
    render(<MyPayTasks workspaceId="ws-1" periodId={null} />)

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Couldn't load your tasks.")
    // The server's own words never reach the screen.
    expect(alert).not.toHaveTextContent("u-other")

    fireEvent.click(screen.getByRole("button", { name: "Retry loading your tasks" }))
    expect(await screen.findByRole("heading", { name: "In progress" })).toBeInTheDocument()
    expect(getMyPayItems).toHaveBeenCalledTimes(2)
  })

  it("shows a loading state while the lines are read", () => {
    vi.mocked(getMyPayItems).mockReturnValue(new Promise(() => {}))
    render(<MyPayTasks workspaceId="ws-1" periodId={null} />)
    expect(screen.getByLabelText("Loading your tasks")).toHaveAttribute("aria-busy", "true")
  })
})
