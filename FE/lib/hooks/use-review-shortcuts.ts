"use client"

import { useEffect, useRef } from "react"

/** A dialog, menu or list holds the keyboard. The task view itself is a dialog, and doesn't count. */
function somethingHoldsTheKeyboard() {
  return !!document.querySelector("[role=dialog]:not([data-task-view]), [role=menu], [role=listbox]")
}

function isField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
}

function isCompositionKey(event: KeyboardEvent) {
  return event.isComposing || event.keyCode === 229
}

/**
 * The review screen's keys, on one listener each. `onKey` gets the lower-cased key of anything typed outside a field and
 * answers whether it used it. Space on a button or a tab stays that control's own.
 *
 * Escape walks back one step at a time, so it has its own capturing listener: `onEscape` answers whether there was a
 * step to take, and only when there wasn't does Escape go on to whatever is behind (the task view closing). It leaves a
 * field's own Escape alone, except the composer's, which is a step of the same ladder.
 */
export function useReviewShortcuts({
  onKey,
  onEscape,
}: {
  onKey: (key: string) => boolean
  onEscape: () => boolean
}) {
  const handlers = useRef({ onKey, onEscape })
  useEffect(() => {
    handlers.current = { onKey, onEscape }
  })

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isCompositionKey(event)) return
      if (isField(event.target) || somethingHoldsTheKeyboard()) return
      if (event.key === " " && event.target instanceof Element && event.target.closest("button, a[href], [role=tab]")) return
      if (handlers.current.onKey(event.key.toLowerCase())) event.preventDefault()
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isCompositionKey(event) || somethingHoldsTheKeyboard()) return
      const inComposer = event.target instanceof Element && !!event.target.closest("[data-review-composer]")
      if (isField(event.target) && !inComposer) return
      if (handlers.current.onEscape()) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener("keydown", handleKey)
    window.addEventListener("keydown", handleEscape, true)
    return () => {
      window.removeEventListener("keydown", handleKey)
      window.removeEventListener("keydown", handleEscape, true)
    }
  }, [])
}
