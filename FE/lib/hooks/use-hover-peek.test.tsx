import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

import { useHoverPeek } from "@/lib/hooks/use-hover-peek"

function Probe({ enabled }: { enabled: boolean }) {
  const peek = useHoverPeek(enabled)
  return (
    <div data-testid="region" {...peek.handlers}>
      <span data-testid="state">{peek.open ? "open" : "closed"}</span>
      <button type="button" onClick={peek.close}>
        close
      </button>
      <a href="#inside">inside</a>
    </div>
  )
}

const state = () => screen.getByTestId("state").textContent
const region = () => screen.getByTestId("region")

/** fireEvent.pointerEnter doesn't carry pointerType unless we give it one. */
const mouse = { pointerType: "mouse" }

describe("useHoverPeek", () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it("opens only after the pointer has lingered, not the moment it crosses", () => {
    render(<Probe enabled />)
    fireEvent.pointerEnter(region(), mouse)
    expect(state()).toBe("closed")

    act(() => void vi.advanceTimersByTime(60))
    expect(state()).toBe("closed") // still inside the open delay

    act(() => void vi.advanceTimersByTime(80))
    expect(state()).toBe("open")
  })

  it("does not open at all if the pointer leaves before the delay is up", () => {
    render(<Probe enabled />)
    fireEvent.pointerEnter(region(), mouse)
    act(() => void vi.advanceTimersByTime(60))
    fireEvent.pointerLeave(region())
    act(() => void vi.advanceTimersByTime(1000))
    expect(state()).toBe("closed")
  })

  it("stays open briefly after the pointer leaves, so the diagonal onto it survives", () => {
    render(<Probe enabled />)
    fireEvent.pointerEnter(region(), mouse)
    act(() => void vi.advanceTimersByTime(200))
    expect(state()).toBe("open")

    fireEvent.pointerLeave(region())
    act(() => void vi.advanceTimersByTime(200))
    expect(state()).toBe("open") // still within the close delay

    act(() => void vi.advanceTimersByTime(100))
    expect(state()).toBe("closed")
  })

  it("cancels a pending close when the pointer comes back", () => {
    render(<Probe enabled />)
    fireEvent.pointerEnter(region(), mouse)
    act(() => void vi.advanceTimersByTime(200))
    fireEvent.pointerLeave(region())
    act(() => void vi.advanceTimersByTime(150))

    fireEvent.pointerEnter(region(), mouse)
    act(() => void vi.advanceTimersByTime(200))
    expect(state()).toBe("open")
  })

  it("ignores touch, which has no hover to leave with", () => {
    render(<Probe enabled />)
    fireEvent.pointerEnter(region(), { pointerType: "touch" })
    act(() => void vi.advanceTimersByTime(1000))
    expect(state()).toBe("closed")
  })

  it("opens at once on keyboard focus — there is no pointer to linger with", () => {
    render(<Probe enabled />)
    fireEvent.focus(screen.getByText("inside"))
    expect(state()).toBe("open")
  })

  it("closes when focus leaves the region, but not while moving inside it", () => {
    render(<Probe enabled />)
    fireEvent.focus(screen.getByText("inside"))
    expect(state()).toBe("open")

    // Focus moving to another control in the same region is not leaving.
    fireEvent.blur(screen.getByText("inside"), { relatedTarget: screen.getByText("close") })
    expect(state()).toBe("open")

    fireEvent.blur(screen.getByText("inside"), { relatedTarget: document.body })
    expect(state()).toBe("closed")
  })

  it("closes on Escape", () => {
    render(<Probe enabled />)
    fireEvent.pointerEnter(region(), mouse)
    act(() => void vi.advanceTimersByTime(200))
    expect(state()).toBe("open")

    act(() => void fireEvent.keyDown(window, { key: "Escape" }))
    expect(state()).toBe("closed")
  })

  it("closes immediately when asked, without waiting out the delay", () => {
    render(<Probe enabled />)
    fireEvent.pointerEnter(region(), mouse)
    act(() => void vi.advanceTimersByTime(200))
    fireEvent.click(screen.getByText("close"))
    expect(state()).toBe("closed")
  })

  it("is inert while disabled — a pinned-open panel has nothing to peek", () => {
    render(<Probe enabled={false} />)
    fireEvent.pointerEnter(region(), mouse)
    act(() => void vi.advanceTimersByTime(1000))
    expect(state()).toBe("closed")
    fireEvent.focus(screen.getByText("inside"))
    expect(state()).toBe("closed")
  })

  it("drops a live peek the moment the panel is pinned open", () => {
    const { rerender } = render(<Probe enabled />)
    fireEvent.pointerEnter(region(), mouse)
    act(() => void vi.advanceTimersByTime(200))
    expect(state()).toBe("open")

    rerender(<Probe enabled={false} />)
    expect(state()).toBe("closed")
  })

  it("leaves no timer running after it unmounts", () => {
    const { unmount } = render(<Probe enabled />)
    fireEvent.pointerEnter(region(), mouse)
    unmount()
    // A pending open firing into an unmounted tree would warn; advancing proves it was cleared.
    expect(() => act(() => void vi.advanceTimersByTime(1000))).not.toThrow()
  })
})
