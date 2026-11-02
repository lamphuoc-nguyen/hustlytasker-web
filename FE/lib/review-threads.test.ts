import { describe, expect, it } from "vitest"

import type { ReviewCommentResponse } from "@/lib/api"
import { buildThreads, filterThreads, type CommentThread } from "@/lib/review-threads"

function note(id: string, overrides: Partial<ReviewCommentResponse> = {}): ReviewCommentResponse {
  return {
    id,
    versionId: "v1",
    parentId: null,
    body: `note ${id}`,
    timecodeMs: 1_000,
    durationMs: null,
    pageNumber: null,
    annotation: null,
    internal: true,
    authorId: "owner",
    guestName: null,
    resolvedAt: null,
    resolvedById: null,
    editedAt: null,
    createdAt: "2026-10-16T08:00:00Z",
    attachments: [],
    reactions: [],
    ...overrides,
  }
}

const OPEN_TEAM = { root: note("team", { body: "Trim the intro" }), replies: [], client: false }
const DONE_TEAM = {
  root: note("done", { body: "Colour pass", resolvedAt: "2026-10-17T08:00:00Z" }),
  replies: [note("reply", { parentId: "done", body: "Fixed in V2", authorId: "editor" })],
  client: false,
}
const OPEN_CLIENT = { root: note("client", { body: "Love this bit", internal: false, guestName: "Mai" }), replies: [], client: true }
const ALL: (CommentThread & { client: boolean })[] = [OPEN_TEAM, DONE_TEAM, OPEN_CLIENT]

const ids = (threads: CommentThread[]) => threads.map((t) => t.root.id)
const nameOf = (c: ReviewCommentResponse) => c.guestName ?? (c.authorId === "editor" ? "Duy" : "Owner")

describe("filterThreads", () => {
  it("with nothing asked for, everything shows", () => {
    expect(ids(filterThreads(ALL, { status: "all" }))).toEqual(["team", "done", "client"])
  })

  it.each([
    ["open", ["team", "client"]],
    ["resolved", ["done"]],
  ] as const)("status %s goes by the thread, whatever its replies are", (status, expected) => {
    expect(ids(filterThreads(ALL, { status }))).toEqual(expected)
  })

  it.each([
    ["internal", ["team", "done"]],
    ["client", ["client"]],
  ] as const)("audience %s", (audience, expected) => {
    expect(ids(filterThreads(ALL, { status: "all", audience }))).toEqual(expected)
  })

  it("a search finds the note's words, in any case", () => {
    expect(ids(filterThreads(ALL, { status: "all", query: "  TRIM " }))).toEqual(["team"])
  })

  it("a search finds a reply's words and shows its whole thread", () => {
    expect(ids(filterThreads(ALL, { status: "all", query: "fixed" }))).toEqual(["done"])
  })

  it("a search finds who wrote it, a reply's author included", () => {
    expect(ids(filterThreads(ALL, { status: "all", query: "duy" }, nameOf))).toEqual(["done"])
    expect(ids(filterThreads(ALL, { status: "all", query: "mai" }, nameOf))).toEqual(["client"])
  })

  it("filters add up", () => {
    expect(ids(filterThreads(ALL, { status: "open", audience: "internal", query: "love" }))).toEqual([])
    expect(ids(filterThreads(ALL, { status: "open", audience: "client", query: "love" }))).toEqual(["client"])
  })

  it("a note with no words can't be found by words, and doesn't break the search", () => {
    const voice = { root: note("voice", { body: null }), replies: [] }

    expect(filterThreads([voice], { status: "all", query: "x" })).toEqual([])
  })

  it("leaves the order it was given", () => {
    const threads = buildThreads([note("b", { timecodeMs: 9_000 }), note("a", { timecodeMs: 2_000 })])

    expect(ids(filterThreads(threads, { status: "all" }))).toEqual(["a", "b"])
  })
})
