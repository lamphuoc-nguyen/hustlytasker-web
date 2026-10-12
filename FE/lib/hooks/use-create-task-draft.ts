"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react"

import {
  removeCreateTaskDraft,
  systemClock,
  writeCreateTaskDraft,
  type DraftClock,
} from "@/lib/create-task-draft"

// Layout effects keep the pending value current within the commit that changed it, so a close handler running right
// after a keystroke still sees that keystroke. On the server there is nothing to save.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

export interface CreateTaskDraftOptions<T> {
  /** From createTaskDraftKey — null while the user or workspace isn't known (nothing is saved then). */
  key: string | null
  /** The form's whole state, as plain JSON-able values. */
  value: T
  /** The caller's launch preset, stored with the draft so a restore can tell it was typed under the same one. */
  preset: string
  /** True when `value` is just the empty launch form — then there is no draft to keep, and a stored one is removed. */
  isPristine: (value: T) => boolean
  debounceMs?: number
  clock?: DraftClock
}

export interface CreateTaskDraftControls {
  /**
   * The dialog is closing: saves the latest edit right now (the debounce never swallows a keystroke), and restarts the
   * draft's 3 minutes even without a new edit — a form left open past 3 minutes and then closed by mistake keeps it.
   */
  flush: () => void
  /**
   * After a successful create: removes the draft and stops this form from ever writing it again (no flush, no timer,
   * no unmount) — the form that created the task must not come back as a draft ([ADD-22]).
   */
  clear: () => void
  /** "Discard": removes the draft. The caller empties the form; its next edit saves a new draft as usual. */
  discard: () => void
}

interface Pending<T> {
  key: string
  value: T
}

interface DraftState<T> {
  /** JSON of the value last accounted for — the mount value counts, so opening a draft isn't an edit by itself. */
  seenJson: string | null
  /** The first key this form saved under. A different one later (another workspace) stops saving altogether. */
  sessionKey: string | null
  pending: Pending<T> | null
  /** What the form holds now, under the key it belongs to — re-stamped when the form closes. */
  latest: Pending<T> | null
  /** The close already saved what the form holds: the unmount that follows it has nothing new to write. */
  closed: boolean
  timer: ReturnType<typeof setTimeout> | null
  blocked: boolean
}

/**
 * Autosaves one create-task form while it is mounted: debounced on every change, flushed synchronously on close, on
 * unmount and when the page is hidden. Mount the form only while its dialog is open and read the draft back with
 * readCreateTaskDraft in its initial state.
 *
 * Closing counts as a save (HustlyTasker parity: its flush-on-close wrote a fresh expiry): the 3 minutes restart when the
 * form closes, edited or not, so a form that sat open past 3 minutes — or a restored draft opened near its end — is still
 * there right after a mistaken close. Only a form that still holds something is kept; after clear() nothing is.
 */
export function useCreateTaskDraft<T>({
  key,
  value,
  preset,
  isPristine,
  debounceMs = 300,
  clock = systemClock,
}: CreateTaskDraftOptions<T>): CreateTaskDraftControls {
  const state = useRef<DraftState<T>>({
    seenJson: null,
    sessionKey: null,
    pending: null,
    latest: null,
    closed: false,
    timer: null,
    blocked: false,
  })
  const config = useRef({ preset, isPristine, clock })

  useIsomorphicLayoutEffect(() => {
    config.current = { preset, isPristine, clock }
  })

  const write = useCallback(() => {
    const s = state.current
    if (s.timer !== null) clearTimeout(s.timer)
    s.timer = null
    const pending = s.pending
    s.pending = null
    if (!pending || s.blocked) return
    const { preset: currentPreset, isPristine: pristine, clock: now } = config.current
    if (pristine(pending.value)) removeCreateTaskDraft(pending.key)
    else writeCreateTaskDraft(pending.key, pending.value, currentPreset, now())
  }, [])

  // The form is closing (X, Esc, a click outside, Cancel, unmount, the tab going away): save what is pending, and
  // restart the 3 minutes of what the form holds even when nothing is pending — a close is a save. The unmount right
  // after a close writes nothing more; a hidden page may come back (bfcache), so it never counts as the close.
  const close = useCallback((pageHidden = false) => {
    const s = state.current
    const hadPending = s.pending !== null
    write()
    const latest = s.latest
    const alreadyClosed = s.closed
    if (!pageHidden) s.closed = true
    if (hadPending || alreadyClosed || s.blocked || !latest) return
    const { preset: currentPreset, isPristine: pristine, clock: now } = config.current
    if (!pristine(latest.value)) writeCreateTaskDraft(latest.key, latest.value, currentPreset, now())
  }, [write])

  useIsomorphicLayoutEffect(() => {
    const s = state.current
    const json = JSON.stringify(value)
    if (s.seenJson === null) {
      // Mount: the value the form opened with (empty, or the restored draft) is the baseline, not an edit.
      s.seenJson = json
      s.sessionKey = key
      if (key) s.latest = { key, value }
      return
    }
    if (!key) return
    if (s.sessionKey === null) {
      s.sessionKey = key
    } else if (s.sessionKey !== key) {
      // The user or workspace changed under an open form: what's typed belongs to the old one. Save it there, then
      // stop — it must never land in the other workspace's draft.
      write()
      s.blocked = true
      return
    }
    if (!s.blocked) s.latest = { key, value }
    if (json === s.seenJson) return
    s.seenJson = json
    // An edit after a close (the dialog stayed open) makes the next close a real one again.
    s.closed = false
    if (s.blocked) return
    s.pending = { key, value }
    if (s.timer !== null) clearTimeout(s.timer)
    s.timer = setTimeout(write, debounceMs)
  }, [key, value, debounceMs, write])

  useEffect(() => {
    // Closing the tab inside the debounce window still keeps the last edit.
    const onPageHide = () => close(true)
    window.addEventListener("pagehide", onPageHide)
    return () => {
      window.removeEventListener("pagehide", onPageHide)
      close()
    }
  }, [close])

  const clear = useCallback(() => {
    const s = state.current
    if (s.timer !== null) clearTimeout(s.timer)
    s.timer = null
    s.pending = null
    s.latest = null
    s.blocked = true
    if (s.sessionKey) removeCreateTaskDraft(s.sessionKey)
  }, [])

  const discard = useCallback(() => {
    const s = state.current
    if (s.timer !== null) clearTimeout(s.timer)
    s.timer = null
    s.pending = null
    // The caller empties the form next; until it re-renders there is nothing of this draft left to keep.
    s.latest = null
    if (s.sessionKey) removeCreateTaskDraft(s.sessionKey)
  }, [])

  return useMemo(() => ({ flush: () => close(), clear, discard }), [close, clear, discard])
}
