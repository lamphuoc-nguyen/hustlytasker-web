import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError, getReviewAssetVersions, getReviewClientComments, getReviewComments, getTaskClientNotes } from "@/lib/api"
import type {
  ReviewAssetVersionItem,
  ReviewAssetVersionsResponse,
  ReviewCommentResponse,
  TaskClientNoteResponse,
} from "@/lib/api"
import {
  OPEN_FEEDBACK_MAX_IN_FLIGHT,
  compareNoteMoment,
  createRequestLimiter,
  loadClientNotes,
  loadOpenFeedback,
  noteSource,
  useOpenFeedback,
} from "./use-open-feedback"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getReviewAssetVersions: vi.fn(),
  getReviewComments: vi.fn(),
  getReviewClientComments: vi.fn(),
  getTaskClientNotes: vi.fn(),
}))

const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })

function version(id: string, versionNumber: number, overrides: Partial<ReviewAssetVersionItem> = {}): ReviewAssetVersionItem {
  return {
    id,
    versionNumber,
    fileName: `cut-v${versionNumber}.mp4`,
    mimeType: "video/mp4",
    sizeBytes: 1,
    pipelineStatus: "READY",
    reviewState: "AWAITING_REVIEW",
    durationMs: 60_000,
    width: 1920,
    height: 1080,
    uploaderId: "u-editor",
    commentCount: 0,
    createdAt: "2026-10-01T10:00:00Z",
    readyAt: "2026-10-01T10:01:00Z",
    current: false,
    playbackId: null,
    thumbnailToken: null,
    ...overrides,
  }
}

function listing(assetId: string, name: string, versions: ReviewAssetVersionItem[]): ReviewAssetVersionsResponse {
  return {
    asset: { id: assetId, name, mediaKind: "VIDEO" } as ReviewAssetVersionsResponse["asset"],
    versions,
  }
}

let seq = 0
function note(versionId: string, overrides: Partial<ReviewCommentResponse> = {}): ReviewCommentResponse {
  seq += 1
  return {
    id: `c${seq}`,
    versionId,
    parentId: null,
    body: `note ${seq}`,
    timecodeMs: null,
    durationMs: null,
    pageNumber: null,
    annotation: null,
    internal: true,
    authorId: "u-sup",
    guestName: null,
    resolvedAt: null,
    resolvedById: null,
    editedAt: null,
    createdAt: `2026-10-02T10:00:${String(seq % 60).padStart(2, "0")}Z`,
    attachments: [],
    reactions: [],
    ...overrides,
  }
}

/** Comments per version id: [team thread, client thread]. */
function serveComments(byVersion: Record<string, [ReviewCommentResponse[], ReviewCommentResponse[]]>) {
  vi.mocked(getReviewComments).mockImplementation(async (id) => ok(byVersion[id]?.[0] ?? []))
  vi.mocked(getReviewClientComments).mockImplementation(async (id) => ok(byVersion[id]?.[1] ?? []))
}

beforeEach(() => {
  vi.resetAllMocks()
  seq = 0
})

describe("noteSource / compareNoteMoment", () => {
  it("reads who a note is from off the note itself", () => {
    expect(noteSource(note("v", { guestName: "Mai (client)", internal: false, authorId: null }))).toBe("client")
    // A decision note on a link without comments is stored internal, and is still the client's.
    expect(noteSource(note("v", { guestName: "Mai (client)", internal: true, authorId: null }))).toBe("client")
    expect(noteSource(note("v", { internal: true }))).toBe("internal")
    expect(noteSource(note("v", { internal: false }))).toBe("team")
  })

  it("orders by timecode, then page, then notes on neither; oldest first on a tie", () => {
    const a = note("v", { timecodeMs: 5_000 })
    const b = note("v", { timecodeMs: 1_000 })
    const c = note("v", { pageNumber: 2 })
    const d = note("v")
    const e = note("v", { timecodeMs: 1_000 })
    expect([d, c, a, e, b].sort(compareNoteMoment).map((n) => n.id)).toEqual([b.id, e.id, a.id, c.id, d.id])
  })
})

describe("loadOpenFeedback", () => {
  it("returns the open root notes of every live version, team and client, newest version first, then by timecode", async () => {
    vi.mocked(getReviewAssetVersions).mockResolvedValue(
      ok(listing("a1", "Launch cut", [version("v1", 1), version("v2", 2, { current: true })]))
    )
    const v1Team = note("v1", { timecodeMs: 40_000, body: "V1 team at 0:40" })
    const v1Client = note("v1", { timecodeMs: 12_000, guestName: "Mai", authorId: null, internal: false, body: "V1 client at 0:12" })
    const v1Resolved = note("v1", { timecodeMs: 1_000, resolvedAt: "2026-10-03T00:00:00Z" })
    const v1Reply = note("v1", { parentId: v1Client.id, internal: false, timecodeMs: 12_000 })
    const v2Team = note("v2", { timecodeMs: 3_000, body: "V2 team at 0:03" })
    serveComments({ v1: [[v1Team, v1Resolved], [v1Client, v1Reply]], v2: [[v2Team], []] })

    const [output] = await loadOpenFeedback(["a1"])

    expect(output.name).toBe("Launch cut")
    expect(output.error).toBeNull()
    expect(output.versions.map((v) => [v.versionNumber, v.current, v.openCount])).toEqual([
      [2, true, 1],
      [1, false, 2],
    ])
    expect(output.versions.flatMap((v) => v.notes.map((n) => n.comment.body))).toEqual([
      "V2 team at 0:03",
      "V1 client at 0:12",
      "V1 team at 0:40",
    ])
    expect(output.versions[1].notes.map((n) => n.source)).toEqual(["client", "internal"])
    expect(output.versions[1].notes[0]).toMatchObject({ assetId: "a1", versionId: "v1", versionNumber: 1, current: false })
  })

  it("never asks for the notes of a version that isn't READY", async () => {
    vi.mocked(getReviewAssetVersions).mockResolvedValue(
      ok(
        listing("a1", "Launch cut", [
          version("v1", 1),
          version("v2", 2, { pipelineStatus: "FAILED" }),
          version("v3", 3, { pipelineStatus: "PROCESSING", current: true }),
        ])
      )
    )
    serveComments({ v1: [[note("v1")], []] })

    const [output] = await loadOpenFeedback(["a1"])

    expect(getReviewComments).toHaveBeenCalledTimes(1)
    expect(getReviewComments).toHaveBeenCalledWith("v1")
    expect(getReviewClientComments).toHaveBeenCalledTimes(1)
    expect(output.versions.map((v) => v.versionId)).toEqual(["v1"])
    expect(output.skippedVersions).toBe(2)
  })

  it("keeps every other version when one version's notes fail, with an error for that version", async () => {
    vi.mocked(getReviewAssetVersions).mockResolvedValue(
      ok(listing("a1", "Launch cut", [version("v1", 1), version("v2", 2, { current: true })]))
    )
    vi.mocked(getReviewComments).mockImplementation(async (id) => {
      if (id === "v1") throw new ApiError(500, "boom")
      return ok([note("v2", { timecodeMs: 1_000, body: "still here" })])
    })
    vi.mocked(getReviewClientComments).mockImplementation(async (id) =>
      ok(id === "v1" ? [note("v1", { guestName: "Mai", authorId: null, internal: false, body: "client on V1" })] : [])
    )

    const [output] = await loadOpenFeedback(["a1"])

    const [v2, v1] = output.versions
    expect(v2).toMatchObject({ versionNumber: 2, error: null, openCount: 1 })
    expect(v2.notes[0].comment.body).toBe("still here")
    expect(v1.error).toBe("Couldn't load the notes on V1.")
    // What did load still shows; the count is unknown, not short.
    expect(v1.notes.map((n) => n.comment.body)).toEqual(["client on V1"])
    expect(v1.openCount).toBeNull()
  })

  it("comes back grouped by output, in the order asked, and survives an output whose versions fail", async () => {
    vi.mocked(getReviewAssetVersions).mockImplementation(async (assetId) => {
      if (assetId === "broken") throw new ApiError(500, "nope")
      return ok(listing(assetId, assetId === "a1" ? "Reel 9:16" : "Story 16:9", [version(`${assetId}-v1`, 1, { current: true })]))
    })
    serveComments({ "a1-v1": [[note("a1-v1", { body: "on the reel" })], []], "a2-v1": [[note("a2-v1", { body: "on the story" })], []] })

    const outputs = await loadOpenFeedback(["a2", "broken", "a1"])

    expect(outputs.map((o) => [o.assetId, o.name])).toEqual([
      ["a2", "Story 16:9"],
      ["broken", null],
      ["a1", "Reel 9:16"],
    ])
    expect(outputs[1].error).toBe("Couldn't load this output's versions.")
    expect(outputs[0].versions[0].notes[0].comment.body).toBe("on the story")
    expect(outputs[2].versions[0].notes[0]).toMatchObject({ assetId: "a1", versionId: "a1-v1" })
  })

  it(`keeps at most ${OPEN_FEEDBACK_MAX_IN_FLIGHT} requests in flight`, async () => {
    let inFlight = 0
    let peak = 0
    const pending: Array<() => void> = []
    const track = <T,>(value: T) => {
      inFlight += 1
      peak = Math.max(peak, inFlight)
      return new Promise<T>((resolve) => {
        pending.push(() => {
          inFlight -= 1
          resolve(value)
        })
      })
    }
    vi.mocked(getReviewAssetVersions).mockImplementation((assetId) =>
      track(ok(listing(assetId, assetId, [1, 2, 3].map((n) => version(`${assetId}-v${n}`, n)))))
    )
    vi.mocked(getReviewComments).mockImplementation((id) => track(ok([note(id)])))
    vi.mocked(getReviewClientComments).mockImplementation(() => track(ok([])))

    const done = loadOpenFeedback(["a1", "a2", "a3", "a4"])
    // 4 version lists + 4 × 3 versions × 2 threads = 28 requests, released one at a time.
    let released = 0
    while (released < 28) {
      await act(async () => {})
      expect(inFlight).toBeLessThanOrEqual(OPEN_FEEDBACK_MAX_IN_FLIGHT)
      const next = pending.shift()
      if (!next) throw new Error(`stalled after ${released} requests`)
      next()
      released += 1
    }
    const outputs = await done
    expect(peak).toBe(OPEN_FEEDBACK_MAX_IN_FLIGHT)
    expect(outputs.flatMap((o) => o.versions)).toHaveLength(12)
  })
})

describe("createRequestLimiter", () => {
  it("starts nothing queued once its load is aborted, and lets the next load's work through", async () => {
    const controller = new AbortController()
    const limit = createRequestLimiter(1)
    let release!: () => void
    const first = vi.fn(() => new Promise<void>((resolve) => (release = resolve)))
    const second = vi.fn(async () => undefined)
    const next = vi.fn(async () => "next")
    const a = limit(first, controller.signal)
    const b = limit(second, controller.signal)
    controller.abort()
    // The next load queues behind the aborted one's running request: still one in flight.
    const c = limit(next, new AbortController().signal)
    expect(next).not.toHaveBeenCalled()
    release()
    await a
    await expect(b).rejects.toThrow("aborted")
    expect(second).not.toHaveBeenCalled()
    await expect(c).resolves.toBe("next")
  })
})

describe("useOpenFeedback", () => {
  beforeEach(() => {
    vi.mocked(getReviewAssetVersions).mockImplementation(async (assetId) =>
      ok(listing(assetId, "Launch cut", [version(`${assetId}-v1`, 1), version(`${assetId}-v2`, 2, { current: true })]))
    )
    serveComments({
      "a1-v1": [[note("a1-v1", { timecodeMs: 2_000 }), note("a1-v1", { timecodeMs: 1_000 })], [note("a1-v1", { guestName: "Mai", authorId: null, internal: false })]],
      "a1-v2": [[note("a1-v2")], []],
    })
  })

  it("loads nothing until the list is shown", async () => {
    const { result, rerender } = renderHook(({ enabled }) => useOpenFeedback({ assetIds: ["a1"], enabled }), {
      initialProps: { enabled: false },
    })
    expect(result.current).toMatchObject({ loading: false, loaded: false, outputs: [], total: 0 })
    expect(getReviewAssetVersions).not.toHaveBeenCalled()

    rerender({ enabled: true })
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.loading).toBe(false)
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(1)
  })

  it("returns the notes in list order and the open count of every live version", async () => {
    const { result } = renderHook(() => useOpenFeedback({ assetIds: ["a1"], enabled: true }))
    await waitFor(() => expect(result.current.loaded).toBe(true))

    expect(result.current.notes.map((n) => [n.versionNumber, n.source])).toEqual([
      [2, "internal"],
      [1, "internal"],
      [1, "internal"],
      [1, "client"],
    ])
    expect(result.current.counts).toEqual([
      { assetId: "a1", versionId: "a1-v2", versionNumber: 2, open: 1 },
      { assetId: "a1", versionId: "a1-v1", versionNumber: 1, open: 3 },
    ])
    expect(result.current.total).toBe(4)
    expect(result.current.complete).toBe(true)
  })

  it("keeps the result when the list is hidden, and reads again on reload", async () => {
    const { result, rerender } = renderHook(({ enabled }) => useOpenFeedback({ assetIds: ["a1"], enabled }), {
      initialProps: { enabled: true },
    })
    await waitFor(() => expect(result.current.loaded).toBe(true))
    rerender({ enabled: false })
    rerender({ enabled: true })
    expect(result.current.loading).toBe(false)
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(1)

    act(() => result.current.reload())
    // The last result stays on screen while the new one loads.
    expect(result.current).toMatchObject({ loading: true, loaded: true, total: 4 })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(2)
  })

  it("drops another task's notes at once and ignores its late answer", async () => {
    let releaseOld!: () => void
    vi.mocked(getReviewAssetVersions).mockImplementation((assetId) => {
      const value = ok(listing(assetId, assetId, [version(`${assetId}-v1`, 1, { current: true })]))
      if (assetId !== "old") return Promise.resolve(value)
      return new Promise((resolve) => (releaseOld = () => resolve(value)))
    })
    const { result, rerender } = renderHook(({ ids }) => useOpenFeedback({ assetIds: ids, enabled: true }), {
      initialProps: { ids: ["old"] },
    })
    rerender({ ids: ["new"] })
    expect(result.current.outputs).toEqual([])
    await waitFor(() => expect(result.current.outputs.map((o) => o.assetId)).toEqual(["new"]))
    await act(async () => releaseOld())
    expect(result.current.outputs.map((o) => o.assetId)).toEqual(["new"])
  })

  it(`keeps at most ${OPEN_FEEDBACK_MAX_IN_FLIGHT} requests in flight across a reload, counting the old load's`, async () => {
    // A fetch can't be called back: the requests an aborted load already started still run, so the next load waits
    // for their slots instead of adding 3 more on top.
    let inFlight = 0
    let peak = 0
    const pending: Array<() => void> = []
    const track = <T,>(value: T) => {
      inFlight += 1
      peak = Math.max(peak, inFlight)
      return new Promise<T>((resolve) => {
        pending.push(() => {
          inFlight -= 1
          resolve(value)
        })
      })
    }
    vi.mocked(getReviewAssetVersions).mockImplementation((assetId) =>
      track(ok(listing(assetId, assetId, [version(`${assetId}-v1`, 1, { current: true })])))
    )
    vi.mocked(getReviewComments).mockImplementation((id) => track(ok([note(id)])))
    vi.mocked(getReviewClientComments).mockImplementation(() => track(ok([])))

    const ids = ["a1", "a2", "a3", "a4"]
    const { result } = renderHook(() => useOpenFeedback({ assetIds: ids, enabled: true }))
    await act(async () => {})
    expect(inFlight).toBe(OPEN_FEEDBACK_MAX_IN_FLIGHT)

    act(() => result.current.reload())
    await act(async () => {})
    expect(inFlight).toBeLessThanOrEqual(OPEN_FEEDBACK_MAX_IN_FLIGHT)

    for (let guard = 0; pending.length > 0; guard += 1) {
      if (guard > 100) throw new Error("never settled")
      await act(async () => pending.shift()!())
      expect(inFlight).toBeLessThanOrEqual(OPEN_FEEDBACK_MAX_IN_FLIGHT)
    }
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(peak).toBe(OPEN_FEEDBACK_MAX_IN_FLIGHT)
    expect(result.current.outputs.map((o) => [o.assetId, o.error])).toEqual(ids.map((id) => [id, null]))
    expect(result.current.total).toBe(4)
  })

  it("WP2.A refreshKey: a change marks the result stale — read again when shown, at once if showing, the last result kept", async () => {
    const { result, rerender } = renderHook(
      ({ enabled, refreshKey }) => useOpenFeedback({ assetIds: ["a1"], enabled, refreshKey }),
      { initialProps: { enabled: true, refreshKey: "0" } }
    )
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(1)

    // Hidden: a change (a note resolved on the page) loads nothing yet.
    rerender({ enabled: false, refreshKey: "1" })
    await act(async () => {})
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(1)
    expect(result.current).toMatchObject({ loading: false, loaded: true, total: 4 })

    // Shown again: read afresh, with the last result on screen meanwhile.
    rerender({ enabled: true, refreshKey: "1" })
    expect(result.current).toMatchObject({ loading: true, loaded: true, total: 4 })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(2)

    // Showing: a change (Confirm fix done resolved the notes on the server) reads again at once.
    serveComments({ "a1-v1": [[], []], "a1-v2": [[], []] })
    rerender({ enabled: true, refreshKey: "2" })
    await waitFor(() => expect(result.current.total).toBe(0))
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(3)
    expect(result.current.counts.map((c) => c.open)).toEqual([0, 0])

    // The same key again is no change.
    rerender({ enabled: true, refreshKey: "2" })
    await act(async () => {})
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(3)
  })

  it('has nothing to load without an output, and says so ("loaded", no notes)', () => {
    const { result } = renderHook(() => useOpenFeedback({ assetIds: [], enabled: true }))
    expect(result.current).toMatchObject({ loading: false, loaded: true, outputs: [], total: 0, complete: true })
    expect(result.current.clientNotes).toBeNull()
    expect(getReviewAssetVersions).not.toHaveBeenCalled()
    expect(getTaskClientNotes).not.toHaveBeenCalled()
  })
})

describe("useOpenFeedback — B2, the client's portal notes", () => {
  const stored: TaskClientNoteResponse[] = [
    { id: "n2", source: "PORTAL", body: "Round two: louder voice", authorLabel: "Brand A", assetId: "a1", versionId: "a1-v2", versionNumber: 2, createdAt: "2026-10-21T09:30:00" },
    { id: "backfill-t1", source: "PORTAL", body: "Old note", authorLabel: null, assetId: null, versionId: null, versionNumber: null, createdAt: "2026-09-30T10:15:00" },
  ]

  beforeEach(() => {
    vi.mocked(getReviewAssetVersions).mockImplementation(async (assetId) =>
      ok(listing(assetId, "Launch cut", [version(`${assetId}-v1`, 1, { current: true })]))
    )
    serveComments({ "a1-v1": [[note("a1-v1")], []] })
  })

  it("reads them with the notes, only while shown, newest first as the API sends them", async () => {
    vi.mocked(getTaskClientNotes).mockResolvedValue(ok(stored))
    const { result, rerender } = renderHook(({ enabled }) => useOpenFeedback({ assetIds: ["a1"], enabled, taskId: "t1" }), {
      initialProps: { enabled: false },
    })
    expect(getTaskClientNotes).not.toHaveBeenCalled()
    expect(result.current.clientNotes).toBeNull()

    rerender({ enabled: true })
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(getTaskClientNotes).toHaveBeenCalledWith("t1")
    expect(result.current.clientNotes?.map((n) => n.id)).toEqual(["n2", "backfill-t1"])
    expect(result.current.total).toBe(1)

    // Read again with the rest on reload.
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(getTaskClientNotes).toHaveBeenCalledTimes(2)
  })

  it("a server before V101 (no such route): not known — null — and the review notes still load", async () => {
    vi.mocked(getTaskClientNotes).mockRejectedValue(new ApiError(404, "Not Found"))
    const { result } = renderHook(() => useOpenFeedback({ assetIds: ["a1"], enabled: true, taskId: "t1" }))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.clientNotes).toBeNull()
    expect(result.current.total).toBe(1)
    expect(result.current.complete).toBe(true)
  })

  it("with no output yet, still reads the task's portal notes", async () => {
    vi.mocked(getTaskClientNotes).mockResolvedValue(ok([]))
    const { result } = renderHook(() => useOpenFeedback({ assetIds: [], enabled: true, taskId: "t1" }))
    expect(result.current.loaded).toBe(false)
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.clientNotes).toEqual([])
    expect(getReviewAssetVersions).not.toHaveBeenCalled()
  })

  it("drops another task's portal notes at once", async () => {
    vi.mocked(getTaskClientNotes).mockImplementation(async (taskId) => ok(taskId === "t1" ? stored : []))
    const { result, rerender } = renderHook(({ taskId }) => useOpenFeedback({ assetIds: ["a1"], enabled: true, taskId }), {
      initialProps: { taskId: "t1" },
    })
    await waitFor(() => expect(result.current.clientNotes).toHaveLength(2))
    rerender({ taskId: "t2" })
    expect(result.current.clientNotes).toBeNull()
    await waitFor(() => expect(result.current.clientNotes).toEqual([]))
  })

  it("loadClientNotes never rejects", async () => {
    vi.mocked(getTaskClientNotes).mockRejectedValue(new Error("offline"))
    await expect(loadClientNotes("t1")).resolves.toBeNull()
    vi.mocked(getTaskClientNotes).mockResolvedValue(ok(stored))
    await expect(loadClientNotes("t1")).resolves.toHaveLength(2)
  })
})
