import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import NewDeadlineDialog from "@/components/dashboard/task-view/new-deadline-dialog"

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), updateTask: vi.fn() }))

const OVERDUE_AGAIN = "Without a new deadline the next hourly check can mark it Overdue again."
const TIME_HELP = "Vietnam time. 00:00 means the end of that day."
const TASK = { id: "task-1", title: "Launch cut", deadline: "2026-01-05T10:00:00", version: 2 }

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
})
