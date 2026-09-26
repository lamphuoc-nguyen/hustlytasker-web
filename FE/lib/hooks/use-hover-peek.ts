"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/** Long enough that crossing the rail on the way somewhere else doesn't flash the panel open. */
const OPEN_DELAY_MS = 120
/**
 * Long enough to move diagonally from the rail onto the panel without losing it — the pointer leaves
 * the rail for a moment before it arrives, and a panel that shuts in that gap is unusable.
 */
const CLOSE_DELAY_MS = 260

export interface HoverPeek {
  open: boolean
  /** Spread onto the region that should hold the peek open — the rail, the strip and the panel alike. */
  handlers: {
    onPointerEnter: (event: React.PointerEvent) => void
    onPointerLeave: () => void
    onFocusCapture: () => void
    onBlurCapture: (event: React.FocusEvent) => void
  }
  /** Shut it now, no delay — following a link inside it, or Escape. */
  close: () => void
}

/**
 * "Peek" a collapsed panel open while the pointer is over it, and let it fall shut again shortly after
 * the pointer leaves.
 *
 * <p>Both sides are delayed on purpose. Without the open delay, sweeping the mouse across the rail to
 * reach the page flashes the panel; without the close delay, the diagonal from a rail icon to the panel
 * passes over the page for a few pixels and shuts the thing you were reaching for.
 *
 * <p>A peek is deliberately not a state anyone can get stuck in: it is never stored, and `enabled`
 * false (the panel is pinned open, or this is a touch screen) makes the whole thing inert.
 */
export function useHoverPeek(enabled: boolean): HoverPeek {
  const [peeking, setPeeking] = useState(false)
  // Derived, not synchronised: pinning the panel open drops any live peek in the same render, with no
  // in-between frame where a peek is still showing over a panel that is already open for good.
  const open = enabled && peeking
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancel = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }

  const close = useCallback(() => {
    cancel()
    setPeeking(false)
  }, [])

  useEffect(() => cancel, [])

  // Escape closes it, the same way it closes every other transient layer.
  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") close()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, close])

  const handlers = {
    onPointerEnter: (event: React.PointerEvent) => {
      // Touch has no hover: a tap would open the panel and then leave it open with nothing to
      // close it. The rail's icons are links in their own right there.
      if (!enabled || event.pointerType === "touch") return
      cancel()
      timer.current = setTimeout(() => setPeeking(true), OPEN_DELAY_MS)
    },
    onPointerLeave: () => {
      if (!enabled) return
      cancel()
      timer.current = setTimeout(() => setPeeking(false), CLOSE_DELAY_MS)
    },
    // Tabbing into the rail counts as reaching for it, and opens it at once — a keyboard user has
    // no pointer to hover with, and a panel that only opens for a mouse is a panel they can't use.
    onFocusCapture: () => {
      if (!enabled) return
      cancel()
      setPeeking(true)
    },
    onBlurCapture: (event: React.FocusEvent) => {
      if (!enabled) return
      // Moving between two controls inside the region is not leaving it.
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
      close()
    },
  }

  return { open, handlers, close }
}
