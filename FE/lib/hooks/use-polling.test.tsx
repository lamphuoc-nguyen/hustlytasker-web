import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { render } from "@testing-library/react"

import { usePolling } from "@/lib/hooks/use-polling"

function Probe({ tick, ms, enabled }: { tick: () => void; ms: number; enabled?: boolean }) {
  usePolling(tick, ms, enabled)
  return null
}

/** jsdom's visibilityState is read-only, so swap in a getter the way a real tab switch would. */
function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true })
  document.dispatchEvent(new Event("visibilitychange"))
}

describe("usePolling", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("does not fire immediately — the first load stays the caller's job", () => {
    const tick = vi.fn()
    render(<Probe tick={tick} ms={1000} />)
    expect(tick).not.toHaveBeenCalled()
  })

  it("fires once per interval while visible", () => {
    const tick = vi.fn()
    render(<Probe tick={tick} ms={1000} />)
    vi.advanceTimersByTime(3000)
    expect(tick).toHaveBeenCalledTimes(3)
  })

  it("stops while the tab is hidden", () => {
    const tick = vi.fn()
    render(<Probe tick={tick} ms={1000} />)
    vi.advanceTimersByTime(1000)
    expect(tick).toHaveBeenCalledTimes(1)

    setVisibility("hidden")
    vi.advanceTimersByTime(10_000)
    expect(tick).toHaveBeenCalledTimes(1)
  })

  it("catches up straight away when the tab comes back, then resumes", () => {
    const tick = vi.fn()
    render(<Probe tick={tick} ms={1000} />)
    setVisibility("hidden")
    vi.advanceTimersByTime(5000)
    expect(tick).toHaveBeenCalledTimes(0)

    setVisibility("visible")
    expect(tick).toHaveBeenCalledTimes(1) // immediately, not after another full interval
    vi.advanceTimersByTime(1000)
    expect(tick).toHaveBeenCalledTimes(2)
  })

  it("does nothing at all when disabled", () => {
    const tick = vi.fn()
    render(<Probe tick={tick} ms={1000} enabled={false} />)
    vi.advanceTimersByTime(10_000)
    expect(tick).not.toHaveBeenCalled()
  })

  it("clears its timer and listener on unmount", () => {
    const tick = vi.fn()
    const { unmount } = render(<Probe tick={tick} ms={1000} />)
    unmount()
    vi.advanceTimersByTime(10_000)
    setVisibility("visible")
    expect(tick).not.toHaveBeenCalled()
  })

  it("always calls the latest tick, so an inline arrow does not go stale", () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = render(<Probe tick={first} ms={1000} />)
    rerender(<Probe tick={second} ms={1000} />)
    vi.advanceTimersByTime(1000)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})
