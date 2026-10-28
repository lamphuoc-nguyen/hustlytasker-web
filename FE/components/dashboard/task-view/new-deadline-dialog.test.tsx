import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { updateTask } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import NewDeadlineDialog from "@/components/dashboard/task-view/new-deadline-dialog"

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), updateTask: vi.fn() }))

const OVERDUE_AGAIN = "Without a new deadline the next hourly check can mark it Overdue again."
// Was "Vietnam time. 00:00 means the end of that day." — the dialog now works in the manager's own zone (V103), and
// all day is an empty time rather than 00:00 (a real midnight can be picked).
const TIME_HELP = "Your time zone (Europe/London, GMT). Leave the time empty for all day: due at the end of that day."
const TASK = { id: "task-1", title: "Launch cut", deadline: "2026-01-05T10:00:00", version: 2 }
/** 18:00 in Vietnam on 5 Jan 2026 = 11:00 in London (GMT). */
const V103_TASK = {
  id: "task-1",
  title: "Launch cut",
  deadline: "2026-01-05T11:00:00Z",
  deadlineAllDay: false,
  deadlineTimeZone: "Asia/Ho_Chi_Minh",
  deadlineDate: "2026-01-05",
  version: 2,
}

// The manager is in London; it's 28 Oct 2026, 10:00 there (GMT after the clocks went back on the 25th). Only Date is
// faked — the dialog's focus handling still needs real timers.
beforeEach(() => {
  vi.stubEnv("TZ", "Europe/London")
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-28T10:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.mocked(updateTask).mockReset()
})

describe("NewDeadlineDialog (AC26)", () => {
  it("prints the fact, keeps the consequence behind the title's (?) and in the dialog's description", async () => {
    render(<NewDeadlineDialog task={TASK} onClose={vi.fn()} />)
    const dialog = await screen.findByRole("dialog", { name: "Set a new deadline?" })

    expect(within(dialog).getByText(/“Launch cut” was due .*, which has passed\./)).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "About setting a new deadline" })).toHaveAccessibleDescription(
      OVERDUE_AGAIN
    )
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining(OVERDUE_AGAIN))
    // Opening still lands on the date, not on the (?) that now comes first.
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Deadline date" })).toHaveFocus())
  })

  it("the time format note waits behind the Time (?) and stays the field's description; the past-time error stays printed", async () => {
    render(<NewDeadlineDialog task={TASK} onClose={vi.fn()} />)
    const dialog = await screen.findByRole("dialog", { name: "Set a new deadline?" })
    const time = within(dialog).getByLabelText("Time")

    expect(within(dialog).getByRole("button", { name: "About Time" })).toHaveAccessibleDescription(TIME_HELP)
    expect(time).toHaveAccessibleDescription(TIME_HELP)
    expect(within(dialog).getByText(TIME_HELP)).not.toBeVisible()
    expect(within(dialog).getByRole("button", { name: "Keep the old deadline" })).toBeVisible()
    // The suggestion (tomorrow) is in the future: no error, and Save works with it.
    expect(within(dialog).queryByText("Pick a date and time that hasn't passed yet.")).not.toBeInTheDocument()
    fireEvent.change(time, { target: { value: "09:30" } })
    expect(time).toHaveValue("09:30")
    expect(within(dialog).getByRole("button", { name: "Save deadline" })).toBeEnabled()
  })

  it("says when it was due in the manager's zone, naming it when the deadline was set elsewhere", async () => {
    render(<NewDeadlineDialog task={V103_TASK} onClose={vi.fn()} />)
    const dialog = await screen.findByRole("dialog", { name: "Set a new deadline?" })
    expect(within(dialog).getByText("“Launch cut” was due 5 Jan 2026, 11:00 GMT, which has passed.")).toBeVisible()
  })

  it("starts on tomorrow at the old time of day in the manager's zone, and saves it in the new format", async () => {
    const saved = { ...V103_TASK, deadline: "2026-10-29T11:00:00Z", deadlineTimeZone: "Europe/London", version: 3 }
    vi.mocked(updateTask).mockResolvedValue({ code: 200, message: "ok", data: saved as unknown as TaskResponse })
    const onClose = vi.fn()
    render(<NewDeadlineDialog task={V103_TASK} onClose={onClose} />)
    const dialog = await screen.findByRole("dialog", { name: "Set a new deadline?" })
    expect(within(dialog).getByLabelText("Time")).toHaveValue("11:00")
    fireEvent.click(within(dialog).getByRole("button", { name: "Save deadline" }))
    await waitFor(() =>
      expect(updateTask).toHaveBeenCalledWith("task-1", {
        deadline: "2026-10-29T11:00:00+00:00",
        deadlineAllDay: false,
        deadlineTimeZone: "Europe/London",
        version: 2,
      })
    )
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(saved))
  })

  it("an empty time saves the whole day in the manager's zone", async () => {
    vi.mocked(updateTask).mockResolvedValue({ code: 200, message: "ok", data: V103_TASK as unknown as TaskResponse })
    render(<NewDeadlineDialog task={V103_TASK} onClose={vi.fn()} />)
    const dialog = await screen.findByRole("dialog", { name: "Set a new deadline?" })
    fireEvent.change(within(dialog).getByLabelText("Time"), { target: { value: "" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Save deadline" }))
    await waitFor(() =>
      expect(updateTask).toHaveBeenCalledWith("task-1", {
        deadlineDate: "2026-10-29",
        deadlineAllDay: true,
        deadlineTimeZone: "Europe/London",
        version: 2,
      })
    )
  })
})
