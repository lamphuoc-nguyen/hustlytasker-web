import { useState } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { createPayrollPeriod, listPayrollPeriods } from "@/lib/api"
import type { ApiResponse, PayrollPeriod, PayrollPeriodListResponse } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import PeriodSelect, {
  PERIOD_SELECT_ALL,
  PERIOD_SELECT_NONE,
  PeriodStatusBadge,
  type PeriodSelectProps,
} from "@/components/dashboard/payroll/period-select"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, listPayrollPeriods: vi.fn(), createPayrollPeriod: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "Success", data }
}

function period(id: string, status: PayrollPeriod["status"], name: string): PayrollPeriod {
  return {
    id,
    workspaceId: "ws-1",
    name,
    status,
    openedAt: null,
    openedById: null,
    lockedAt: null,
    lockedById: null,
    closedAt: null,
    closedById: null,
    legacyMonth: null,
    legacyYear: null,
    version: 0,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    taskCount: null,
    completedTaskCount: null,
    unfinishedTaskCount: null,
    payTotalVnd: null,
    bonusTotalVnd: null,
  }
}

const OCT = period("pp-oct", "OPEN", "October 2026")
const SEP = period("pp-sep", "LOCKED", "September 2026")
const AUG = period("pp-aug", "CLOSED", "August 2026")

function list(overrides: Partial<PayrollPeriodListResponse> = {}): PayrollPeriodListResponse {
  return {
    periods: [OCT, SEP, AUG],
    defaultPeriodId: "pp-oct",
    suggestedName: "November 2026",
    tasksWithoutPeriodCount: null,
    ...overrides,
  }
}

/** Keeps the value the way a screen does, and records every value it was handed. */
function Harness({
  initial = null,
  onPick = () => {},
  ...props
}: Partial<PeriodSelectProps> & { initial?: string | null; onPick?: (value: string) => void }) {
  const [value, setValue] = useState<string | null>(initial)
  return (
    <PeriodSelect
      workspaceId="ws-1"
      {...props}
      value={value}
      onValueChange={(next) => {
        onPick(next)
        setValue(next)
      }}
    />
  )
}

/** The trigger once the list has loaded (the same element as while loading, but enabled). */
async function readyTrigger(name = "Payroll period") {
  await waitFor(() => expect(screen.getByRole("combobox", { name })).toBeEnabled())
  return screen.getByRole("combobox", { name })
}

async function openList(name = "Payroll period") {
  fireEvent.click(await readyTrigger(name))
  return screen.findByRole("listbox")
}

function choose(list: HTMLElement, name: string | RegExp) {
  const option = within(list).getByRole("option", { name })
  // Base UI takes a mouse click only on an item the pointer went down on (or the highlighted one).
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset()
  vi.mocked(createPayrollPeriod).mockReset()
})

describe("PeriodSelect", () => {
  it("waits for the list without claiming there is no period", () => {
    vi.mocked(listPayrollPeriods).mockReturnValue(new Promise(() => {}))
    render(<Harness />)

    const trigger = screen.getByRole("combobox", { name: "Payroll period" })
    expect(trigger).toHaveTextContent("Loading…")
    expect(trigger).toHaveAttribute("aria-busy", "true")
    expect(screen.queryByText("No periods yet")).not.toBeInTheDocument()
  })

  it("lists the periods newest first with their status and hands back the picked id", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list()))
    const onPick = vi.fn()
    render(<Harness initial="pp-oct" onPick={onPick} />)

    const trigger = await readyTrigger()
    expect(trigger).toHaveTextContent("October 2026, Open")

    const options = within(await openList()).getAllByRole("option")
    expect(options.map((o) => o.textContent)).toEqual([
      "October 2026, Open",
      "September 2026, Locked",
      "August 2026, Closed",
    ])

    choose(screen.getByRole("listbox"), /September 2026/)
    expect(onPick).toHaveBeenCalledWith("pp-sep")
    await waitFor(() => expect(trigger).toHaveTextContent("September 2026, Locked"))
  })

  it("offers All periods and No period with the filter words", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list()))
    const onPick = vi.fn()
    render(<Harness initial={PERIOD_SELECT_ALL} onPick={onPick} allPeriodsOption noPeriodOption="Without a period" />)

    expect(await readyTrigger()).toHaveTextContent("All periods")

    const listbox = await openList()
    expect(within(listbox).getAllByRole("option")[0]).toHaveTextContent("All periods")
    choose(listbox, "Without a period")
    expect(onPick).toHaveBeenCalledWith(PERIOD_SELECT_NONE)
    expect(PERIOD_SELECT_NONE).toBe("none")
    expect(PERIOD_SELECT_ALL).toBe("all")
  })

  it("lists only the periods asked for and greys out the ones that can't be picked", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list()))
    render(
      <Harness
        initial="pp-sep"
        include={(p) => p.status !== "CLOSED"}
        isDisabled={(p) => p.status !== "OPEN"}
      />,
    )

    const listbox = await openList()
    const options = within(listbox).getAllByRole("option")
    expect(options).toHaveLength(2)
    expect(within(listbox).getByRole("option", { name: /September 2026/ })).toHaveAttribute("aria-disabled", "true")
    expect(within(listbox).getByRole("option", { name: /October 2026/ })).not.toHaveAttribute("aria-disabled", "true")
  })

  it("names a period the list doesn't have instead of showing an id", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list()))
    render(<Harness initial="pp-gone" />)

    expect(await readyTrigger()).toHaveTextContent("Unknown period")
  })

  it("says there is no period yet, with no way to create one for an editor", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list({ periods: [], defaultPeriodId: null })))
    render(<Harness />)

    await waitFor(() => expect(screen.getByRole("combobox", { name: "Payroll period" })).toHaveTextContent("No periods yet"))
    expect(screen.getByRole("combobox", { name: "Payroll period" })).toBeDisabled()
    expect(screen.queryByRole("button", { name: /create/i })).not.toBeInTheDocument()
  })

  it("lets an admin create the first period, prefilled, and picks it", async () => {
    vi.mocked(listPayrollPeriods)
      .mockResolvedValueOnce(ok(list({ periods: [], defaultPeriodId: null, suggestedName: "October 2026" })))
      // The read after the create has the new period.
      .mockResolvedValue(ok(list({ periods: [OCT], defaultPeriodId: "pp-oct" })))
    vi.mocked(createPayrollPeriod).mockResolvedValue(ok(OCT))
    const onPick = vi.fn()
    render(<Harness canCreate onPick={onPick} />)

    expect(await screen.findByText("No periods yet")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Create your first period" }))

    const dialog = await screen.findByRole("dialog", { name: "Create your first period" })
    expect(within(dialog).getByLabelText("Name")).toHaveValue("October 2026")
    fireEvent.click(within(dialog).getByRole("button", { name: "Create period" }))

    await waitFor(() => expect(onPick).toHaveBeenCalledWith("pp-oct"))
    expect(createPayrollPeriod).toHaveBeenCalledWith("ws-1", { name: "October 2026" })
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(await readyTrigger()).toHaveTextContent("October 2026")
  })

  it("offers Create period at the end of the list for an admin, without handing it back as a value", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list()))
    const onPick = vi.fn()
    render(<Harness initial="pp-oct" canCreate onPick={onPick} />)

    const listbox = await openList()
    const options = within(listbox).getAllByRole("option")
    expect(options[options.length - 1]).toHaveTextContent("Create period")
    choose(listbox, "Create period")

    const dialog = await screen.findByRole("dialog", { name: "Create period" })
    expect(within(dialog).getByLabelText("Name")).toHaveValue("November 2026")
    expect(onPick).not.toHaveBeenCalled()
  })

  it("says when there is no open period to pick from", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list({ periods: [SEP], defaultPeriodId: null })))
    render(<Harness include={(p) => p.status === "OPEN"} canCreate />)

    expect(await screen.findByText("No open period")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Create period" })).toBeInTheDocument()
  })

  it("shows a failed read in English with a retry", async () => {
    vi.mocked(listPayrollPeriods)
      .mockRejectedValueOnce(new ApiError(500, "Lỗi máy chủ"))
      .mockResolvedValueOnce(ok(list()))
    render(<Harness initial="pp-oct" />)

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load the payroll periods.")
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))

    expect(await readyTrigger()).toHaveTextContent("October 2026")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(listPayrollPeriods).toHaveBeenCalledTimes(2)
  })

  it("takes its name from an outside label", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list()))
    render(
      <>
        <label htmlFor="task-period">Period</label>
        <Harness id="task-period" initial="pp-oct" />
      </>,
    )
    expect(await readyTrigger("Period")).toHaveTextContent("October 2026")
  })
})

describe("PeriodStatusBadge", () => {
  it("words every status", () => {
    render(
      <>
        <PeriodStatusBadge status="OPEN" />
        <PeriodStatusBadge status="LOCKED" />
        <PeriodStatusBadge status="CLOSED" />
      </>,
    )
    expect(screen.getByText("Open")).toBeInTheDocument()
    expect(screen.getByText("Locked")).toBeInTheDocument()
    expect(screen.getByText("Closed")).toBeInTheDocument()
  })

  it("reads at 12 px, the Badge's default size (CO-31: it used to be the 10 px `sm`)", () => {
    render(<PeriodStatusBadge status="LOCKED" />)
    const badge = screen.getByText("Locked")
    expect(badge).toHaveClass("text-xs", "h-5")
    expect(badge.className).not.toMatch(/text-\[/)
  })
})
