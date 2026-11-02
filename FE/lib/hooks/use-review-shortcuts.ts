"use client"

import { useEffect, useRef } from "react"

/**
 * A dialog, menu or list holds the keyboard, and so does a range being dragged: it answers Escape itself. The task view
 * is a dialog too, and doesn't count.
 */
function somethingHoldsTheKeyboard() {
  return !!document.querySelector("[role=dialog]:not([data-task-view]), [role=menu], [role=listbox], [data-range-gesture]")
}

function isField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
}

function isCompositionKey(event: KeyboardEvent) {
  return event.isComposing || event.keyCode === 229
}

/** Keys that mean something else with Shift. Any other keeps its meaning, as it does with Caps Lock on. */
const SHIFTED_KEYS = new Set(["arrowleft", "arrowright", "i", "o", "r"])

/** What was pressed, spelled the way the screens' tables do: "k", "shift+i", "?", "mod+z". The browser keeps the rest. */
function comboOf(event: KeyboardEvent): string | null {
  if (event.altKey) return null
  const key = event.key.toLowerCase()
  if (event.ctrlKey || event.metaKey) return key === "z" ? (event.shiftKey ? "mod+shift+z" : "mod+z") : null
  return event.shiftKey && SHIFTED_KEYS.has(key) ? `shift+${key}` : key
}

/**
 * The review screen's keys, on one listener each. `keys` is what this screen answers to right now; anything else is left
 * alone. Keys typed in a field are that field's, and Space on a button or a tab stays that control's own.
 *
 * Escape walks back one step at a time, so it has its own capturing listener: `onEscape` answers whether there was a
 * step to take, and only when there wasn't does Escape go on to whatever is behind (the task view closing). It leaves a
 * field's own Escape alone, except the composer's, which is a step of the same ladder.
 */
export function useReviewShortcuts({
  keys,
  onEscape,
}: {
  keys: Record<string, () => void>
  onEscape: () => boolean
}) {
  const handlers = useRef({ keys, onEscape })
  useEffect(() => {
    handlers.current = { keys, onEscape }
  })

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isCompositionKey(event)) return
      if (isField(event.target) || somethingHoldsTheKeyboard()) return
      if (event.key === " " && event.target instanceof Element && event.target.closest("button, a[href], [role=tab]")) return
      const combo = comboOf(event)
      const run = combo ? handlers.current.keys[combo] : undefined
      if (!run) return
      event.preventDefault()
      run()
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
