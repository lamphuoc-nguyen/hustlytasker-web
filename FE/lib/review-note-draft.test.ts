import { beforeEach, describe, expect, it } from "vitest"

import {
  REVIEW_NOTE_DRAFT_PREFIX,
  REVIEW_NOTE_DRAFT_TTL_MS,
  clearGuestNoteDrafts,
  clearStaffNoteDrafts,
  readNoteDrafts,
  writeNoteDrafts,
} from "@/lib/review-note-draft"
import { draftKey, emptyDraft, type NoteDraft } from "@/lib/review-session"

const SCOPE = "staff:u1:task-1"
const KEY = draftKey("v1")
const note = (overrides: Partial<NoteDraft> = {}) => ({ ...emptyDraft("v1"), body: "Trim the intro", ...overrides })

beforeEach(() => {
  localStorage.clear()
})

describe("review note drafts", () => {
  it("a note comes back as it was written", () => {
    const section = { startMs: 2_000, endMs: 5_000 }
    writeNoteDrafts(SCOPE, { [KEY]: note({ anchorMs: 12_000, general: true, section }) }, 1_000)

    expect(readNoteDrafts(SCOPE, 2_000)[KEY]).toMatchObject({
      versionId: "v1",
      body: "Trim the intro",
      anchorMs: 12_000,
      general: true,
      section,
    })
  })

  it("an image can't be kept, so the restored draft counts what to ask for again", () => {
    const files = [new File(["x"], "a.png"), new File(["y"], "b.png")]
    writeNoteDrafts(SCOPE, { [KEY]: note({ files }) }, 1_000)

    const restored = readNoteDrafts(SCOPE, 2_000)[KEY]

    expect(restored.files).toEqual([])
    expect(restored.lostFiles).toBe(2)
  })

  it("a drawing comes back finished, never with the pen still down", () => {
    const drawing = { atMs: 7_000, shapes: [], redo: [], base: [], editing: true }
    writeNoteDrafts(SCOPE, { [KEY]: note({ drawing }) }, 1_000)

    expect(readNoteDrafts(SCOPE, 2_000)[KEY].drawing?.editing).toBe(false)
  })

  it("the video doesn't play on after a reload because of a pause from before it", () => {
    writeNoteDrafts(SCOPE, { [KEY]: note({ autoPaused: true }) }, 1_000)

    expect(readNoteDrafts(SCOPE, 2_000)[KEY].autoPaused).toBe(false)
  })

  it("an empty draft isn't kept, and the last one gone clears the entry", () => {
    writeNoteDrafts(SCOPE, { [KEY]: note() }, 1_000)
    writeNoteDrafts(SCOPE, { [KEY]: emptyDraft("v1") }, 2_000)

    expect(localStorage.getItem(`${REVIEW_NOTE_DRAFT_PREFIX}${SCOPE}`)).toBeNull()
  })

  it("a day after the last edit it is gone", () => {
    writeNoteDrafts(SCOPE, { [KEY]: note() }, 1_000)

    expect(readNoteDrafts(SCOPE, 1_000 + REVIEW_NOTE_DRAFT_TTL_MS - 1)[KEY]).toBeDefined()
    expect(readNoteDrafts(SCOPE, 1_000 + REVIEW_NOTE_DRAFT_TTL_MS)).toEqual({})
    expect(localStorage.getItem(`${REVIEW_NOTE_DRAFT_PREFIX}${SCOPE}`)).toBeNull()
  })

  it.each([
    ["broken JSON", "{not json"],
    ["an older build's envelope", JSON.stringify({ v: 0, savedAt: 1_000, drafts: {} })],
    ["no time on it", JSON.stringify({ v: 1, drafts: {} })],
  ])("%s reads as no draft, and is removed", (_name, raw) => {
    localStorage.setItem(`${REVIEW_NOTE_DRAFT_PREFIX}${SCOPE}`, raw)

    expect(readNoteDrafts(SCOPE, 2_000)).toEqual({})
    expect(localStorage.getItem(`${REVIEW_NOTE_DRAFT_PREFIX}${SCOPE}`)).toBeNull()
  })

  it("a malformed note is skipped, the others survive", () => {
    localStorage.setItem(
      `${REVIEW_NOTE_DRAFT_PREFIX}${SCOPE}`,
      JSON.stringify({ v: 1, savedAt: 1_000, drafts: { bad: { body: 3 }, [KEY]: note() } })
    )

    expect(Object.keys(readNoteDrafts(SCOPE, 2_000))).toEqual([KEY])
  })

  it("a note is only ever read back in its own scope", () => {
    writeNoteDrafts(SCOPE, { [KEY]: note() }, 1_000)

    expect(readNoteDrafts("staff:u2:task-1", 2_000)).toEqual({})
  })

  it("sign-out takes this user's notes and nobody else's", () => {
    writeNoteDrafts("staff:u1:task-1", { [KEY]: note() }, 1_000)
    writeNoteDrafts("staff:u1:task-2", { [KEY]: note() }, 1_000)
    writeNoteDrafts("staff:u2:task-1", { [KEY]: note() }, 1_000)
    writeNoteDrafts("guest:slug", { [KEY]: note() }, 1_000)

    clearStaffNoteDrafts("u1")

    expect(readNoteDrafts("staff:u1:task-1", 2_000)).toEqual({})
    expect(readNoteDrafts("staff:u1:task-2", 2_000)).toEqual({})
    expect(readNoteDrafts("staff:u2:task-1", 2_000)[KEY]).toBeDefined()
    expect(readNoteDrafts("guest:slug", 2_000)[KEY]).toBeDefined()
  })

  it("sign-out with no known user clears every staff note", () => {
    writeNoteDrafts("staff:u2:task-1", { [KEY]: note() }, 1_000)

    clearStaffNoteDrafts(null)

    expect(readNoteDrafts("staff:u2:task-1", 2_000)).toEqual({})
  })

  it("Not you? clears that link's notes only", () => {
    writeNoteDrafts("guest:a", { [KEY]: note() }, 1_000)
    writeNoteDrafts("guest:b", { [KEY]: note() }, 1_000)

    clearGuestNoteDrafts("a")

    expect(readNoteDrafts("guest:a", 2_000)).toEqual({})
    expect(readNoteDrafts("guest:b", 2_000)[KEY]).toBeDefined()
  })
})
