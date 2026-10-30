import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import { DeadlineCell, deadlineLabel } from "@/components/dashboard/project/deadline-cell"

// The viewer sits in Tokyo (GMT+9, no daylight saving) — so a Vietnam-set deadline reads two hours later, and nothing
// here passes just because the machine running the suite is in Vietnam.
const ZONE = "Asia/Tokyo"

/** 18:00 in Vietnam on 29 Oct = 20:00 in Tokyo. */
const VN_TIMED = { deadline: "2026-10-29T11:00:00Z", deadlineAllDay: false, deadlineTimeZone: "Asia/Ho_Chi_Minh", deadlineDate: "2026-10-29" }
/** All of 29 Oct in London. */
const LONDON_ALL_DAY = { deadline: "2026-10-29T23:59:59Z", deadlineAllDay: true, deadlineTimeZone: "Europe/London", deadlineDate: "2026-10-29" }
/** All of 29 Oct in Tokyo — the viewer's own zone. */
const TOKYO_ALL_DAY = { deadline: "2026-10-29T14:59:59Z", deadlineAllDay: true, deadlineTimeZone: ZONE, deadlineDate: "2026-10-29" }

beforeEach(() => {
  vi.stubEnv("TZ", ZONE)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("deadlineLabel", () => {
  // Was: "reads the stored Vietnam wall time". Deadlines are moments now (V103): a timed one reads in the viewer's zone,
  // an all-day one is its own date; an old zone-less value still reads as Vietnam time.
  it("reads a timed deadline in the viewer's zone and an all-day one as its date", () => {
    expect(deadlineLabel(VN_TIMED)).toBe("Oct 29, 20:00")
    expect(deadlineLabel(LONDON_ALL_DAY)).toBe("Oct 29")
    expect(deadlineLabel(null)).toBeNull()
  })

  it("still reads the legacy Vietnam wall time", () => {
    expect(deadlineLabel("2026-10-29T00:00:00")).toBe("Oct 29")
    expect(deadlineLabel("2026-10-29T18:30:00")).toBe("Oct 29, 20:30")
  })
})

describe("DeadlineCell", () => {
  it("shows the time to a reader, in their zone", () => {
    render(<DeadlineCell value={VN_TIMED} canEdit={false} onSave={vi.fn()} />)
    expect(screen.getByText("Oct 29, 20:00")).toBeInTheDocument()
  })

  it("says on hover that an all-day deadline set elsewhere is that day in its zone", () => {
    render(<DeadlineCell value={LONDON_ALL_DAY} canEdit={false} onSave={vi.fn()} />)
    expect(screen.getByText("Oct 29")).toHaveAttribute("title", "All day in Europe/London")
  })

  it("names the viewer's zone in the picker", async () => {
    render(<DeadlineCell value={TOKYO_ALL_DAY} canEdit onSave={vi.fn()} />)
    const trigger = screen.getByRole("button", { name: "Deadline Oct 29, change" })
    expect(trigger).not.toHaveAttribute("title")
    fireEvent.click(trigger)
    expect(await screen.findByText("GMT+9")).toBeInTheDocument()
  })

  it("a quick time saves the same day at that time in the viewer's zone, and keeps the picker open", async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<DeadlineCell value={TOKYO_ALL_DAY} canEdit onSave={onSave} />)
    fireEvent.click(screen.getByRole("button", { name: "Deadline Oct 29, change" }))
    fireEvent.click(await screen.findByRole("button", { name: "18:00" }))
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ deadline: "2026-10-29T18:00:00+09:00", deadlineAllDay: false, deadlineTimeZone: ZONE })
    )
    expect(screen.getByRole("button", { name: "All day" })).toBeInTheDocument()
  })

  it("a typed time saves on Enter; All day saves the date in the viewer's zone", async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<DeadlineCell value={VN_TIMED} canEdit onSave={onSave} />)
    fireEvent.click(screen.getByRole("button", { name: "Deadline Oct 29, 20:00, change" }))
    const input = await screen.findByLabelText("Deadline time")
    expect(input).toHaveValue("20:00")
    fireEvent.change(input, { target: { value: "14:45" } })
    fireEvent.keyDown(input, { key: "Enter" })
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ deadline: "2026-10-29T14:45:00+09:00", deadlineAllDay: false, deadlineTimeZone: ZONE })
    )
    fireEvent.click(screen.getByRole("button", { name: "All day" }))
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ deadlineDate: "2026-10-29", deadlineAllDay: true, deadlineTimeZone: ZONE })
    )
  })

  it("Clear removes the deadline", async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<DeadlineCell value={VN_TIMED} canEdit onSave={onSave} />)
    fireEvent.click(screen.getByRole("button", { name: "Deadline Oct 29, 20:00, change" }))
    fireEvent.click(await screen.findByRole("button", { name: "Clear" }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null))
  })

  it("with no deadline yet, a time waits for a day, and the day is saved at that time", async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<DeadlineCell value={null} canEdit onSave={onSave} />)
    fireEvent.click(screen.getByRole("button", { name: "Set a deadline" }))
    fireEvent.click(await screen.findByRole("button", { name: "17:00" }))
    expect(onSave).not.toHaveBeenCalled()
    const day = screen.getAllByRole("button").find((b) => b.textContent === "15" && b.closest("[role=grid], table"))
    expect(day).toBeDefined()
    fireEvent.click(day!)
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        deadline: expect.stringMatching(/^\d{4}-\d{2}-15T17:00:00\+09:00$/),
        deadlineAllDay: false,
        deadlineTimeZone: ZONE,
      })
    )
  })

  it("a day picked with no time is all day", async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<DeadlineCell value={null} canEdit onSave={onSave} />)
    fireEvent.click(screen.getByRole("button", { name: "Set a deadline" }))
    const day = (await screen.findAllByRole("button")).find((b) => b.textContent === "15" && b.closest("[role=grid], table"))
    fireEvent.click(day!)
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        deadlineDate: expect.stringMatching(/^\d{4}-\d{2}-15$/),
        deadlineAllDay: true,
        deadlineTimeZone: ZONE,
      })
    )
  })
})
