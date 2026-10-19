"use client"

import { useCallback, useMemo, useReducer } from "react"

import type { InvoiceDoc } from "./invoice-model"

/**
 * The editor's document with undo / redo (UX-SPEC §7.6): every user edit is one step (`commit`), up to 100 kept; a new
 * step clears redo. Automatic setup — the opening's ticked tasks, the agency name arriving, the server taking stale
 * tasks off — is not a step and doesn't make the editor dirty (`amend`); the parts of it that must hold in every
 * snapshot (a stale task can never come back with Undo) are applied to the history too (`amendAll`).
 */

export const HISTORY_LIMIT = 100

interface Step {
  doc: InvoiceDoc
  /** What the step from this document to the next did ("added a line") — announced on undo / redo. */
  label: string
  /** Names the step for whoever offered to undo it (a toast's Undo undoes its own step, never a later one). */
  id?: string
}

/** Options of one committed step. */
export interface CommitOptions {
  /** See `Step.id`. */
  id?: string
  /**
   * The step leaves the editor clean (not dirty): "Discard" of a restored draft puts the fresh sheet back — undoable, but
   * nothing to save or to ask about on close until the next real edit.
   */
  clean?: boolean
}

export interface EditorHistory {
  past: Step[]
  present: InvoiceDoc
  future: Step[]
  /** A user change happened (or a draft was restored): closing asks first. */
  dirty: boolean
  /** The last undo / redo, for the live region; bumps `seq` every time. */
  lastHistory: { kind: "undo" | "redo"; label: string; seq: number } | null
}

export type EditorAction =
  | { type: "commit"; label: string; update: (doc: InvoiceDoc) => InvoiceDoc; options?: CommitOptions }
  | { type: "amend"; update: (doc: InvoiceDoc) => InvoiceDoc }
  | { type: "amendAll"; update: (doc: InvoiceDoc) => InvoiceDoc }
  /** A popover's live changes (made with `amend`) become one step, from the document it opened on. */
  | { type: "record"; from: InvoiceDoc; label: string }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset"; doc: InvoiceDoc; dirty: boolean }

function same(a: InvoiceDoc, b: InvoiceDoc): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

export function editorReducer(state: EditorHistory, action: EditorAction): EditorHistory {
  switch (action.type) {
    case "commit": {
      const next = action.update(state.present)
      if (same(next, state.present)) return state
      const step: Step = { doc: state.present, label: action.label, ...(action.options?.id ? { id: action.options.id } : {}) }
      const past = [...state.past, step].slice(-HISTORY_LIMIT)
      return { ...state, past, present: next, future: [], dirty: !action.options?.clean }
    }
    case "amend": {
      const next = action.update(state.present)
      return next === state.present ? state : { ...state, present: next }
    }
    case "amendAll": {
      const present = action.update(state.present)
      const past = state.past.map((step) => ({ ...step, doc: action.update(step.doc) }))
      const future = state.future.map((step) => ({ ...step, doc: action.update(step.doc) }))
      return { ...state, past, present, future }
    }
    case "record": {
      if (same(action.from, state.present)) return state
      const past = [...state.past, { doc: action.from, label: action.label }].slice(-HISTORY_LIMIT)
      return { ...state, past, future: [], dirty: true }
    }
    case "undo": {
      const step = state.past[state.past.length - 1]
      if (!step) return state
      return {
        ...state,
        past: state.past.slice(0, -1),
        present: step.doc,
        future: [{ doc: state.present, label: step.label }, ...state.future],
        dirty: true,
        lastHistory: { kind: "undo", label: step.label, seq: (state.lastHistory?.seq ?? 0) + 1 },
      }
    }
    case "redo": {
      const step = state.future[0]
      if (!step) return state
      return {
        ...state,
        past: [...state.past, { doc: state.present, label: step.label }].slice(-HISTORY_LIMIT),
        present: step.doc,
        future: state.future.slice(1),
        dirty: true,
        lastHistory: { kind: "redo", label: step.label, seq: (state.lastHistory?.seq ?? 0) + 1 },
      }
    }
    case "reset":
      return { past: [], present: action.doc, future: [], dirty: action.dirty, lastHistory: null }
  }
}

export function initialHistory(doc: InvoiceDoc, dirty = false): EditorHistory {
  return { past: [], present: doc, future: [], dirty, lastHistory: null }
}

export interface InvoiceEditorControls {
  history: EditorHistory
  doc: InvoiceDoc
  canUndo: boolean
  canRedo: boolean
  commit: (label: string, update: (doc: InvoiceDoc) => InvoiceDoc, options?: CommitOptions) => void
  amend: (update: (doc: InvoiceDoc) => InvoiceDoc) => void
  amendAll: (update: (doc: InvoiceDoc) => InvoiceDoc) => void
  record: (from: InvoiceDoc, label: string) => void
  undo: () => void
  redo: () => void
  reset: (doc: InvoiceDoc, dirty: boolean) => void
}

export function useInvoiceEditor(init: () => EditorHistory): InvoiceEditorControls {
  const [history, dispatch] = useReducer(editorReducer, undefined, init)
  const commit = useCallback(
    (label: string, update: (doc: InvoiceDoc) => InvoiceDoc, options?: CommitOptions) =>
      dispatch({ type: "commit", label, update, options }),
    [],
  )
  const amend = useCallback((update: (doc: InvoiceDoc) => InvoiceDoc) => dispatch({ type: "amend", update }), [])
  const amendAll = useCallback((update: (doc: InvoiceDoc) => InvoiceDoc) => dispatch({ type: "amendAll", update }), [])
  const record = useCallback((from: InvoiceDoc, label: string) => dispatch({ type: "record", from, label }), [])
  const undo = useCallback(() => dispatch({ type: "undo" }), [])
  const redo = useCallback(() => dispatch({ type: "redo" }), [])
  const reset = useCallback((doc: InvoiceDoc, dirty: boolean) => dispatch({ type: "reset", doc, dirty }), [])
  return useMemo(
    () => ({
      history,
      doc: history.present,
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
      commit,
      amend,
      amendAll,
      record,
      undo,
      redo,
      reset,
    }),
    [history, commit, amend, amendAll, record, undo, redo, reset],
  )
}
