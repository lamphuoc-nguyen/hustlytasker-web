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
  markIn,
  markOut,
  playWindowOn,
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

describe("a range note's play window", () => {
  const RANGE: NoteTarget = { ...NOTE, atMs: 8_000, endMs: 12_000, frameMs: 8_000 }
  const opened = reduce(EMPTY_SESSION, { type: "open-note", note: RANGE })

  it("opens with the note, on that note's version", () => {
    expect(opened.playWindow).toEqual({ versionId: "v1", startMs: 8_000, endMs: 12_000, loop: false })
    expect(playWindowOn(opened, "v1")).toBe(opened.playWindow)
    expect(playWindowOn(opened, "v2")).toBeNull()
  })

  it("a note at one moment has none, and takes away the one before", () => {
    expect(reduce(opened, { type: "open-note", note: NOTE }).playWindow).toBeNull()
  })

  it("a note lit up where the viewer already is leaves playback theirs", () => {
    const state = reduce(EMPTY_SESSION, { type: "open-note", note: RANGE, inPlace: true })

    expect(state.focus?.commentId).toBe("c1")
    expect(state.playWindow).toBeNull()
  })

  it("Loop goes on from note to note", () => {
    const looping = reduce(opened, { type: "toggle-loop" })

    expect(reduce(looping, { type: "open-note", note: RANGE }).playWindow?.loop).toBe(true)
  })

  it("closing it leaves the note open", () => {
    const closed = reduce(opened, { type: "close-window" })

    expect(closed.playWindow).toBeNull()
    expect(closed.focus?.commentId).toBe("c1")
  })

  it("with none, there's nothing to loop or close", () => {
    expect(reduce(EMPTY_SESSION, { type: "toggle-loop" })).toBe(EMPTY_SESSION)
    expect(reduce(EMPTY_SESSION, { type: "close-window" })).toBe(EMPTY_SESSION)
  })
})

describe("marking a range with I and O", () => {
  it("I starts one, and the end follows the playhead until it's set", () => {
    expect(markIn(null, 8_000)).toEqual({ startMs: 8_000, endMs: null })
  })

  it("I moves the start and keeps the end", () => {
    expect(markIn({ startMs: 2_000, endMs: 12_000 }, 8_000)).toEqual({ startMs: 8_000, endMs: 12_000 })
  })

  it("I past the end drops that end", () => {
    expect(markIn({ startMs: 2_000, endMs: 5_000 }, 8_000)).toEqual({ startMs: 8_000, endMs: null })
  })

  it("O finishes one", () => {
    expect(markOut({ startMs: 8_000, endMs: null }, 12_000)).toEqual({ startMs: 8_000, endMs: 12_000 })
  })

  it("O moves the end of a finished one", () => {
    expect(markOut({ startMs: 8_000, endMs: 12_000 }, 15_000)).toEqual({ startMs: 8_000, endMs: 15_000 })
  })

  it("O with nothing marked runs from the beginning, like an editor's out-point", () => {
    expect(markOut(null, 12_000)).toEqual({ startMs: 0, endMs: 12_000 })
  })

  it("O before a start with no end yet: the two swap roles", () => {
    expect(markOut({ startMs: 12_000, endMs: null }, 8_000)).toEqual({ startMs: 8_000, endMs: 12_000 })
  })

  it("O before a finished range's start: that start no longer applies", () => {
    expect(markOut({ startMs: 12_000, endMs: 15_000 }, 8_000)).toEqual({ startMs: 0, endMs: 8_000 })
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
