"use client"

import { useEffect, useMemo, useReducer, useState } from "react"

import { readNoteDrafts, writeNoteDrafts } from "@/lib/review-note-draft"
import {
  EMPTY_SESSION,
  reviewSessionReducer,
  type NoteDraft,
  type NoteTarget,
} from "@/lib/review-session"

/**
 * The review session of one screen (lib/review-session.ts), with its drafts kept in this browser under `scope`. Null
 * while the viewer isn't known: nothing is read or saved until they are. Saving waits for the read, or the empty first
 * state would wipe what's stored.
 */
export function useReviewSession(scope: string | null) {
  const [state, dispatch] = useReducer(reviewSessionReducer, EMPTY_SESSION)
  const [hydratedScope, setHydratedScope] = useState<string | null>(null)

  // Adjusted during render, like the page's other switches: the very first effect must already see the read drafts.
  if (scope && hydratedScope !== scope) {
    setHydratedScope(scope)
    dispatch({ type: "hydrate", drafts: readNoteDrafts(scope) })
  }

  useEffect(() => {
    if (scope && hydratedScope === scope) writeNoteDrafts(scope, state.drafts)
  }, [scope, hydratedScope, state.drafts])

  const actions = useMemo(
    () => ({
      openNote: (note: NoteTarget, inPlace = false) => dispatch({ type: "open-note", note, inPlace }),
      clearFocus: () => dispatch({ type: "clear-focus" }),
      closeWindow: () => dispatch({ type: "close-window" }),
      toggleLoop: () => dispatch({ type: "toggle-loop" }),
      openComposer: (versionId: string, parentId: string | null = null, autoPaused = false) =>
        dispatch({ type: "open-composer", versionId, parentId, autoPaused }),
      holdComposer: (versionId: string, autoPaused = false) => dispatch({ type: "hold-composer", versionId, autoPaused }),
      closeComposer: () => dispatch({ type: "close-composer" }),
      updateDraft: (key: string, change: Partial<NoteDraft>, playheadMs: number) =>
        dispatch({ type: "update-draft", key, change, playheadMs }),
      retarget: (key: string, atMs: number) => dispatch({ type: "retarget", key, atMs }),
      removeDraft: (key: string) => dispatch({ type: "remove-draft", key }),
      restoreDraft: (key: string, draft: NoteDraft) => dispatch({ type: "restore-draft", key, draft }),
      clearDrafts: () => dispatch({ type: "clear-drafts" }),
    }),
    []
  )

  const composerDraft = state.composer ? (state.drafts[state.composer] ?? null) : null
  return { state, composerDraft, ...actions }
}
