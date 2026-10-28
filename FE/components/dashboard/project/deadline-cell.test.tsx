import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import { DeadlineCell, deadlineLabel } from "@/components/dashboard/project/deadline-cell"

describe("deadlineLabel", () => {
  it("reads the stored Vietnam wall time: the day alone for all day, the day and time otherwise", () => {
    expect(deadlineLabel("2026-10-29T00:00:00")).toBe("Oct 29")
    expect(deadlineLabel("2026-10-29T18:30:00")).toBe("Oct 29, 18:30")
    expect(deadlineLabel(null)).toBeNull()
  })
})

describe("DeadlineCell", () => {
  it("shows the time to a reader", () => {
    render(<DeadlineCell deadline="2026-10-29T18:00:00" canEdit={false} onSave={vi.fn()} />)
    expect(screen.getByText("Oct 29, 18:00")).toBeInTheDocument()
  })

  it("a quick time saves the same day at that time, and keeps the picker open", async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<DeadlineCell deadline="2026-10-29T00:00:00" canEdit onSave={onSave} />)
    fireEvent.click(screen.getByRole("button", { name: "Deadline Oct 29, change" }))
    fireEvent.click(await screen.findByRole("button", { name: "18:00" }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("2026-10-29T18:00:00"))
    expect(screen.getByRole("button", { name: "All day" })).toBeInTheDocument()
  })

  it("a typed time saves on Enter; All day goes back to a whole-day deadline", async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<DeadlineCell deadline="2026-10-29T09:00:00" canEdit onSave={onSave} />)
    fireEvent.click(screen.getByRole("button", { name: "Deadline Oct 29, 09:00, change" }))
    const input = await screen.findByLabelText("Deadline time")
    fireEvent.change(input, { target: { value: "14:45" } })
    fireEvent.keyDown(input, { key: "Enter" })
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("2026-10-29T14:45:00"))
    fireEvent.click(screen.getByRole("button", { name: "All day" }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("2026-10-29T00:00:00"))
  })

  it("with no deadline yet, a time waits for a day, and the day is saved at that time", async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<DeadlineCell deadline={null} canEdit onSave={onSave} />)
    fireEvent.click(screen.getByRole("button", { name: "Set a deadline" }))
    fireEvent.click(await screen.findByRole("button", { name: "17:00" }))
    expect(onSave).not.toHaveBeenCalled()
    const day = screen.getAllByRole("button").find((b) => b.textContent === "15" && b.closest("[role=grid], table"))
    expect(day).toBeDefined()
    fireEvent.click(day!)
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-15T17:00:00$/)))
  })
})
