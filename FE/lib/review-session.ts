/**
 * The one moment a review screen has open. Every way into a note (a card, a timecode, a timeline marker, Open feedback)
 * asks for the same `openNote`, and every surface (the picture, the timeline, the composer) reads from here, so none of
 * them can disagree. What the screen shows is derived from this state and the playhead rather than switched on and off,
 * which is why a drawing can't stay behind on the wrong frame: nothing has to remember to hide it.
 *
 * Pure: no React and no DOM, so both review pages can share it and the rules are testable on their own. The playhead
 * stays out, it changes many times a second; selectors take it as an argument.
 *
 * Drafts are keyed by version and parent, so a note can't drift to another cut and a half-written reply can't become a
 * new note. `files` are live File objects: they stay in memory and never reach storage (lib/review-note-draft.ts).
 */
import type { ReviewCommentResponse } from "@/lib/api"
import { parseDrawing, type DrawingShape } from "@/lib/review-drawing"

/** A time range for the next note: the in-point first, `endMs` null until the out-point is set. */
export interface DraftSection {
  startMs: number
  endMs: number | null
}

/** A note's drawing while it is written. `base` is the round being edited's starting point: Cancel goes back to it. */
export interface DraftDrawing {
  atMs: number
  /** VX-E07: on a PDF the drawing belongs to a page; `atMs` is unused there. */
  page?: number
  shapes: DrawingShape[]
  redo: DrawingShape[]
  base: DrawingShape[]
  editing: boolean
}

export interface NoteDraft {
  versionId: string
  /** The thread a reply answers; null for a new note. */
  parentId: string | null
  body: string
  /** Where the note points. Null follows the playhead, until the note has content. */
  anchorMs: number | null
  /** About the whole cut rather than a moment (the composer's General). */
  general: boolean
  section: DraftSection | null
  drawing: DraftDrawing | null
  files: File[]
  /** Images a restored draft had: their bytes can't be kept, so the composer asks for them again. */
  lostFiles: number
  /** Opening this note stopped the video, so sending it plays on. */
  autoPaused: boolean
}

/** A note on screen: everything needed to show it, so it opens before its version's comments have loaded. */
export interface FocusedNote {
  /** New on every open, so opening the same note twice still runs what follows an open. */
  token: number
  commentId: string
  versionId: string
  /** Where the note starts. */
  atMs: number | null
  /** Where a range note ends. */
  endMs: number | null
  page: number | null
  /** The frame its drawing was made on. */
  frameMs: number | null
  shapes: DrawingShape[]
}

/** The stretch a range note plays within, from opening it until someone leaves. */
export interface PlayWindow {
  versionId: string
  startMs: number
  endMs: number
  loop: boolean
}

export interface ReviewSessionState {
  focus: FocusedNote | null
  playWindow: PlayWindow | null
  /** The draft the composer shows; null while it's closed. */
  composer: string | null
  drafts: Record<string, NoteDraft>
}

export const EMPTY_SESSION: ReviewSessionState = { focus: null, playWindow: null, composer: null, drafts: {} }

export function draftKey(versionId: string, parentId: string | null = null): string {
  return `${versionId}|${parentId ?? "root"}`
}

export function emptyDraft(versionId: string, parentId: string | null = null): NoteDraft {
  return {
    versionId,
    parentId,
    body: "",
    anchorMs: null,
    general: false,
    section: null,
    drawing: null,
    files: [],
    lostFiles: 0,
    autoPaused: false,
  }
}

/** Something worth keeping: the state a draft stops following the playhead and starts surviving a version switch. */
export function hasContent(draft: NoteDraft | null | undefined): boolean {
  if (!draft) return false
  return (
    draft.body.trim().length > 0 ||
    draft.section !== null ||
    draft.drawing !== null ||
    draft.files.length > 0 ||
    draft.lostFiles > 0
  )
}

export type NoteTarget = Omit<FocusedNote, "token">

/** What opening a saved note needs from it. A drawing without its own frame sits on the note's moment. */
export function noteTargetOf(comment: ReviewCommentResponse): NoteTarget {
  const drawing = parseDrawing(comment.annotation)
  return {
    commentId: comment.id,
    versionId: comment.versionId,
    atMs: comment.timecodeMs,
    endMs: comment.timecodeMs !== null && comment.durationMs ? comment.timecodeMs + comment.durationMs : null,
    page: comment.pageNumber ?? null,
    frameMs: drawing?.atMs ?? comment.timecodeMs,
    shapes: drawing?.items ?? [],
  }
}

export type ReviewSessionAction =
  /** `inPlace`: the note lights up where the viewer already is (one just sent), and playback stays theirs. */
  | { type: "open-note"; note: NoteTarget; inPlace?: boolean }
  | { type: "clear-focus" }
  | { type: "close-window" }
  | { type: "toggle-loop" }
  | { type: "open-composer"; versionId: string; parentId?: string | null; autoPaused?: boolean }
  /** The cursor arrived in an always-present box: whichever note it shows stays; none yet, it's this version's new one. */
  | { type: "hold-composer"; versionId: string; autoPaused?: boolean }
  | { type: "close-composer" }
  /** A change to a draft. `playheadMs` is where the note lands if this change is its first content. */
  | { type: "update-draft"; key: string; change: Partial<NoteDraft>; playheadMs: number }
  /** The note points at this moment from now on (the composer's "Use 0:20"). */
  | { type: "retarget"; key: string; atMs: number }
  /** Sent, or thrown away. */
  | { type: "remove-draft"; key: string }
  | { type: "restore-draft"; key: string; draft: NoteDraft }
  /** Drafts read back from storage. One already being written here wins over its stored copy. */
  | { type: "hydrate"; drafts: Record<string, NoteDraft> }
  /** Someone else is at the keyboard now ("Not you?"): nothing written so far is theirs. */
  | { type: "clear-drafts" }

/** A range note plays within its range; a note at one moment has nothing to hold to. Loop carries over to the next one. */
function windowOf(note: NoteTarget, previous: PlayWindow | null): PlayWindow | null {
  if (note.atMs === null || note.endMs === null) return null
  return { versionId: note.versionId, startMs: note.atMs, endMs: note.endMs, loop: previous?.loop ?? false }
}

function applyChange(draft: NoteDraft, change: Partial<NoteDraft>, playheadMs: number): NoteDraft {
  const next = { ...draft, ...change }
  // The first content sets the moment; emptied again, the note is free to follow the playhead once more.
  if (!hasContent(next)) next.anchorMs = null
  else if (next.anchorMs === null) next.anchorMs = playheadMs
  return next
}

export function reviewSessionReducer(state: ReviewSessionState, action: ReviewSessionAction): ReviewSessionState {
  switch (action.type) {
    case "open-note": {
      const focus = { ...action.note, token: (state.focus?.token ?? 0) + 1 }
      return action.inPlace ? { ...state, focus } : { ...state, focus, playWindow: windowOf(action.note, state.playWindow) }
    }
    case "clear-focus":
      return state.focus ? { ...state, focus: null } : state
    case "close-window":
      return state.playWindow ? { ...state, playWindow: null } : state
    case "toggle-loop":
      return state.playWindow ? { ...state, playWindow: { ...state.playWindow, loop: !state.playWindow.loop } } : state
    case "open-composer": {
      const key = draftKey(action.versionId, action.parentId ?? null)
      const existing = state.drafts[key]
      const draft = existing ?? emptyDraft(action.versionId, action.parentId ?? null)
      return {
        ...state,
        composer: key,
        drafts: { ...state.drafts, [key]: { ...draft, autoPaused: draft.autoPaused || !!action.autoPaused } },
      }
    }
    case "hold-composer": {
      const key = state.composer ?? draftKey(action.versionId)
      const draft = state.drafts[key] ?? emptyDraft(action.versionId)
      return {
        ...state,
        composer: key,
        drafts: { ...state.drafts, [key]: { ...draft, autoPaused: draft.autoPaused || !!action.autoPaused } },
      }
    }
    case "close-composer":
      return state.composer ? { ...state, composer: null } : state
    case "update-draft": {
      const [versionId, parent] = action.key.split("|")
      const draft = state.drafts[action.key] ?? emptyDraft(versionId, parent === "root" ? null : parent)
      return { ...state, drafts: { ...state.drafts, [action.key]: applyChange(draft, action.change, action.playheadMs) } }
    }
    case "retarget": {
      const draft = state.drafts[action.key]
      if (!draft) return state
      return { ...state, drafts: { ...state.drafts, [action.key]: { ...draft, anchorMs: action.atMs } } }
    }
    case "remove-draft": {
      if (!(action.key in state.drafts) && state.composer !== action.key) return state
      const drafts = { ...state.drafts }
      delete drafts[action.key]
      return { ...state, drafts, composer: state.composer === action.key ? null : state.composer }
    }
    case "restore-draft":
      return { ...state, drafts: { ...state.drafts, [action.key]: action.draft }, composer: action.key }
    case "hydrate":
      return { ...state, drafts: { ...action.drafts, ...state.drafts } }
    case "clear-drafts":
      return { ...state, drafts: {}, composer: null }
  }
}

/** The window on this version, if any. It waits on its own version rather than holding another cut to its times. */
export function playWindowOn(state: ReviewSessionState, versionId: string | null): PlayWindow | null {
  return state.playWindow && state.playWindow.versionId === versionId ? state.playWindow : null
}

/** I: the range starts here. An end already set stays, unless it would now come first. */
export function markIn(section: DraftSection | null, atMs: number): DraftSection {
  const end = section?.endMs ?? null
  return { startMs: atMs, endMs: end !== null && end > atMs ? end : null }
}

/**
 * O: the range ends here. With no start marked it runs from the beginning, like an out-point in an editor. Before a start
 * that has no end yet, the two simply swap roles; before a finished range's start, that start no longer applies.
 */
export function markOut(section: DraftSection | null, atMs: number): DraftSection {
  if (!section) return { startMs: 0, endMs: atMs }
  if (section.startMs <= atMs) return { startMs: section.startMs, endMs: atMs }
  return section.endMs === null ? { startMs: atMs, endMs: section.startMs } : { startMs: 0, endMs: atMs }
}

/** Where a draft points right now: its own moment once it has one, else the playhead. */
export function anchorOf(draft: NoteDraft, playheadMs: number): number {
  return draft.anchorMs ?? playheadMs
}

/** How near the playhead must be to a frame to count as on it: a seek lands on the nearest frame, not the exact ms. */
export function frameTolerance(frameDurationMs: number): number {
  return Math.max(frameDurationMs, 50)
}

/**
 * The composer offers to move a note to the playhead only when that would change something: a new note that has its own
 * moment, with the playhead visibly elsewhere. A drawing belongs to its frame and a range to its handles.
 */
export function canRetarget(draft: NoteDraft, playheadMs: number, toleranceMs: number): boolean {
  if (draft.anchorMs === null || draft.parentId !== null || draft.general) return false
  if ((draft.drawing?.shapes.length ?? 0) > 0 || draft.section?.endMs != null) return false
  return Math.abs(playheadMs - draft.anchorMs) > toleranceMs
}

/** A drawing being written stays on the picture while the pen is down, and on its own frame once it's done. */
export function draftDrawingShown(
  drawing: DraftDrawing | null,
  at: { playheadMs: number; toleranceMs: number; paused: boolean }
): boolean {
  if (!drawing) return false
  return drawing.editing || (at.paused && Math.abs(at.playheadMs - drawing.atMs) <= at.toleranceMs)
}

/**
 * A focused note's drawing is on the picture only while the video is stopped on the frame it was made on, or the page.
 * Leave the frame and it goes; come back and it returns. There is no separate "shown" state to fall out of step.
 */
export function focusedDrawing(
  focus: FocusedNote | null,
  at: { versionId: string | null; playheadMs: number; frameMs: number; paused: boolean; page?: number }
): DrawingShape[] | null {
  if (!focus || focus.shapes.length === 0 || focus.versionId !== at.versionId) return null
  if (focus.page !== null) return focus.page === at.page ? focus.shapes : null
  if (!at.paused || focus.frameMs === null) return null
  return Math.abs(at.playheadMs - focus.frameMs) <= at.frameMs ? focus.shapes : null
}
