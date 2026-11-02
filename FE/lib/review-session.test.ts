import { describe, expect, it } from "vitest"

import type { DrawingShape } from "@/lib/review-drawing"
import {
  EMPTY_SESSION,
  anchorOf,
  canRetarget,
  draftDrawingShown,
  draftKey,
  emptyDraft,
  focusedDrawing,
  hasContent,
  reviewSessionReducer as reduce,
  type NoteTarget,
  type ReviewSessionState,
} from "@/lib/review-session"

const SHAPE = { tool: "rect", color: "#fff", width: 0.006, x: 0, y: 0, w: 0.2, h: 0.2 } as DrawingShape
const NOTE: NoteTarget = {
  commentId: "c1",
  versionId: "v1",
  atMs: 3_000,
  endMs: null,
  page: null,
  frameMs: 3_000,
  shapes: [SHAPE],
}
const ROOT = draftKey("v1")
const FRAME = 40

function typed(state: ReviewSessionState, body: string, playheadMs: number, key = ROOT) {
  return reduce(state, { type: "update-draft", key, change: { body }, playheadMs })
}

const composing = reduce(EMPTY_SESSION, { type: "open-composer", versionId: "v1" })

describe("opening a note", () => {
  it("replaces the note before it, and each open is new", () => {
    const first = reduce(EMPTY_SESSION, { type: "open-note", note: NOTE })
    const second = reduce(first, { type: "open-note", note: NOTE })

    expect(second.focus?.commentId).toBe("c1")
    expect(second.focus?.token).toBeGreaterThan(first.focus!.token)
  })

  it("leaves a draft alone", () => {
    const state = typed(composing, "Half a thought", 12_000)

    const next = reduce(state, { type: "open-note", note: NOTE })

    expect(next.drafts[ROOT].body).toBe("Half a thought")
    expect(next.composer).toBe(ROOT)
  })
})

describe("a focused note's drawing", () => {
  const focus = reduce(EMPTY_SESSION, { type: "open-note", note: NOTE }).focus
  const at = { versionId: "v1", playheadMs: 3_000, frameMs: FRAME, paused: true }

  it("shows while stopped on its frame", () => {
    expect(focusedDrawing(focus, at)).toEqual([SHAPE])
  })

  it("keeps showing within a frame of it: a seek lands on the nearest frame, not the exact millisecond", () => {
    expect(focusedDrawing(focus, { ...at, playheadMs: 3_030 })).toEqual([SHAPE])
  })

  it("goes when the playhead leaves the frame, and comes back with it", () => {
    expect(focusedDrawing(focus, { ...at, playheadMs: 3_100 })).toBeNull()
    expect(focusedDrawing(focus, at)).toEqual([SHAPE])
  })

  it("goes while the video plays", () => {
    expect(focusedDrawing(focus, { ...at, paused: false })).toBeNull()
  })

  it("is never drawn on another version", () => {
    expect(focusedDrawing(focus, { ...at, versionId: "v2" })).toBeNull()
  })

  it("on a PDF it belongs to the page, whatever the clock says", () => {
    const pdf = { ...focus!, page: 3, frameMs: null, atMs: null }

    expect(focusedDrawing(pdf, { ...at, page: 3, playheadMs: 0 })).toEqual([SHAPE])
    expect(focusedDrawing(pdf, { ...at, page: 2 })).toBeNull()
  })

  it("no focus, no shapes: nothing to draw", () => {
    expect(focusedDrawing(null, at)).toBeNull()
    expect(focusedDrawing({ ...focus!, shapes: [] }, at)).toBeNull()
  })
})

describe("the moment a note points at", () => {
  it("follows the playhead while the note is empty: finding the frame first is a real way to work", () => {
    expect(anchorOf(composing.drafts[ROOT], 12_000)).toBe(12_000)
    expect(anchorOf(composing.drafts[ROOT], 14_000)).toBe(14_000)
  })

  it("stops at the first word, wherever the playhead goes next", () => {
    const state = typed(composing, "T", 12_000)
    const later = typed(state, "Trim", 20_000)

    expect(anchorOf(later.drafts[ROOT], 30_000)).toBe(12_000)
  })

  it.each([
    ["a range", { section: { startMs: 2_000, endMs: 5_000 } }],
    ["an image", { files: [new File(["x"], "a.png")] }],
    [
      "a drawing",
      { drawing: { atMs: 12_000, shapes: [SHAPE], redo: [], base: [], editing: false } },
    ],
  ])("%s stops it too", (_name, change) => {
    const state = reduce(composing, { type: "update-draft", key: ROOT, change, playheadMs: 12_000 })

    expect(state.drafts[ROOT].anchorMs).toBe(12_000)
  })

  it("moves only when asked", () => {
    const state = typed(composing, "Trim", 12_000)

    const moved = reduce(state, { type: "retarget", key: ROOT, atMs: 20_000 })

    expect(anchorOf(moved.drafts[ROOT], 30_000)).toBe(20_000)
  })
})

describe("moving a note to the playhead", () => {
  const written = { ...emptyDraft("v1"), body: "Trim", anchorMs: 12_000 }

  it("is offered once the playhead has visibly left the note's moment", () => {
    expect(canRetarget(written, 20_000, FRAME)).toBe(true)
    expect(canRetarget(written, 12_020, FRAME)).toBe(false)
  })

  it.each([
    ["an empty note, which follows the playhead anyway", { anchorMs: null }],
    ["a reply, which has no moment", { parentId: "c1" }],
    ["a General note", { general: true }],
    ["a finished range", { section: { startMs: 1_000, endMs: 2_000 } }],
    [
      "a drawing, which belongs to its frame",
      { drawing: { atMs: 12_000, shapes: [SHAPE], redo: [], base: [], editing: false } },
    ],
  ])("isn't offered on %s", (_name, change) => {
    expect(canRetarget({ ...written, ...change }, 20_000, FRAME)).toBe(false)
  })
})

describe("a drawing being written", () => {
  const drawing = { atMs: 7_000, shapes: [SHAPE], redo: [], base: [], editing: false }
  const at = { playheadMs: 7_000, toleranceMs: FRAME, paused: true }

  it("stays while the pen is down, wherever the playhead is", () => {
    expect(draftDrawingShown({ ...drawing, editing: true }, { ...at, playheadMs: 20_000, paused: false })).toBe(true)
  })

  it("once done, shows on its own frame only", () => {
    expect(draftDrawingShown(drawing, at)).toBe(true)
    expect(draftDrawingShown(drawing, { ...at, playheadMs: 20_000 })).toBe(false)
    expect(draftDrawingShown(drawing, { ...at, paused: false })).toBe(false)
  })

  it("none, nothing to show", () => {
    expect(draftDrawingShown(null, at)).toBe(false)
  })
})

describe("drafts", () => {
  it("are per version: a note can't reach another cut", () => {
    const v1 = typed(composing, "Meant for V1", 1_000)
    const v2 = reduce(v1, { type: "open-composer", versionId: "v2" })

    expect(v2.drafts[draftKey("v2")].body).toBe("")
    expect(v2.drafts[ROOT].body).toBe("Meant for V1")
  })

  it("a reply is its own draft: it can't turn into a new note", () => {
    const reply = reduce(EMPTY_SESSION, { type: "open-composer", versionId: "v1", parentId: "c1" })
    const written = typed(reply, "Half a reply", 1_000, draftKey("v1", "c1"))

    const note = reduce(written, { type: "open-composer", versionId: "v1" })

    expect(note.composer).toBe(ROOT)
    expect(note.drafts[ROOT].body).toBe("")
    expect(note.drafts[draftKey("v1", "c1")].body).toBe("Half a reply")
  })

  it("closing the composer keeps everything in the draft", () => {
    const section = { startMs: 2_000, endMs: 5_000 }
    const state = reduce(typed(composing, "Half", 1_000), {
      type: "update-draft",
      key: ROOT,
      change: { section },
      playheadMs: 1_000,
    })

    const closed = reduce(state, { type: "close-composer" })

    expect(closed.composer).toBeNull()
    expect(closed.drafts[ROOT]).toMatchObject({ body: "Half", section })
  })

  it("the cursor arriving in the box keeps the note it shows: a reply stays a reply", () => {
    const reply = reduce(EMPTY_SESSION, { type: "open-composer", versionId: "v1", parentId: "c1" })

    const held = reduce(reply, { type: "hold-composer", versionId: "v1", autoPaused: true })

    expect(held.composer).toBe(draftKey("v1", "c1"))
    expect(held.drafts[draftKey("v1", "c1")].autoPaused).toBe(true)
  })

  it("with no note yet, the cursor arriving starts this version's new one", () => {
    expect(reduce(EMPTY_SESSION, { type: "hold-composer", versionId: "v1" }).composer).toBe(ROOT)
  })

  it("remembers that opening one stopped the video, whichever opening did", () => {
    const opened = reduce(EMPTY_SESSION, { type: "open-composer", versionId: "v1", autoPaused: true })
    const reopened = reduce(opened, { type: "open-composer", versionId: "v1" })

    expect(reopened.drafts[ROOT].autoPaused).toBe(true)
  })

  it("removing one closes the composer if it was showing it, and undo brings it all back", () => {
    const state = typed(composing, "Half", 1_000)
    const saved = state.drafts[ROOT]

    const removed = reduce(state, { type: "remove-draft", key: ROOT })
    expect(removed.composer).toBeNull()
    expect(removed.drafts[ROOT]).toBeUndefined()

    const restored = reduce(removed, { type: "restore-draft", key: ROOT, draft: saved })
    expect(restored.composer).toBe(ROOT)
    expect(restored.drafts[ROOT]).toEqual(saved)
  })

  it("a draft being written wins over its stored copy", () => {
    const state = typed(composing, "Newer", 1_000)

    const hydrated = reduce(state, {
      type: "hydrate",
      drafts: {
        [ROOT]: { ...emptyDraft("v1"), body: "Older" },
        [draftKey("v2")]: { ...emptyDraft("v2"), body: "From before" },
      },
    })

    expect(hydrated.drafts[ROOT].body).toBe("Newer")
    expect(hydrated.drafts[draftKey("v2")].body).toBe("From before")
  })

  it("Not you? takes every note and closes the composer: the next person finds nothing", () => {
    const cleared = reduce(typed(composing, "Mine", 1_000), { type: "clear-drafts" })

    expect(cleared.drafts).toEqual({})
    expect(cleared.composer).toBeNull()
  })

  it("whitespace isn't content", () => {
    expect(hasContent({ ...emptyDraft("v1"), body: "   " })).toBe(false)
    expect(hasContent(null)).toBe(false)
  })

  it("images a reload couldn't keep still count, so the draft isn't taken for empty", () => {
    expect(hasContent({ ...emptyDraft("v1"), lostFiles: 2 })).toBe(true)
  })
})
