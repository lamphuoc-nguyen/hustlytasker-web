import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, render, screen } from "@testing-library/react"

import { useNowAt } from "@/lib/hooks/use-now-at"

function Probe({ at }: { at: string | null }) {
  const now = useNowAt(at)
  const pending = at !== null && new Date(at).getTime() > now.getTime()
  return <p>{pending ? "pending" : "done"}</p>
}

describe("useNowAt", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-10-08T03:00:00Z"))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("reads the clock again once the moment has passed", () => {
    render(<Probe at="2026-10-08T03:30:00Z" />)
    expect(screen.getByText("pending")).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(29 * 60_000)
    })
    expect(screen.getByText("pending")).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(2 * 60_000)
    })
    expect(screen.getByText("done")).toBeTruthy()
  })

  it("refreshes a stale clock when a moment that has already passed arrives", () => {
    const { rerender } = render(<Probe at={null} />)
    // An hour on without a render: the hook's last reading is still 03:00.
    vi.setSystemTime(new Date("2026-10-08T04:00:00Z"))
    rerender(<Probe at="2026-10-08T03:30:00Z" />)
    act(() => {
      vi.advanceTimersByTime(0)
    })
    expect(screen.getByText("done")).toBeTruthy()
  })
})
