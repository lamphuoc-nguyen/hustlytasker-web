import { describe, expect, it } from "vitest"

import type { UploadStatusResponse } from "@/lib/api"
import {
  createUploadRuntime,
  newUploadItem,
  nextToStart,
  phaseFromPipeline,
  retryPlan,
  uploadQueueReducer,
  uploadStatusText,
  type UploadQueueAction,
  type UploadQueueItem,
} from "@/components/dashboard/files/upload-queue"

function item(id: string, overrides: Partial<Parameters<typeof newUploadItem>[0]> = {}): UploadQueueItem {
  return newUploadItem({
    id,
    idempotencyKey: `key-${id}`,
    name: `${id}.mp4`,
    totalBytes: 1000,
    folderKey: "root",
    targetFolderId: "folder-a",
    intent: "NEW_ASSET",
    ...overrides,
  })
}

function run(state: UploadQueueItem[], ...actions: UploadQueueAction[]) {
  return actions.reduce(uploadQueueReducer, state)
}

const byId = (state: UploadQueueItem[], id: string) => state.find((u) => u.id === id)!

describe("uploadQueueReducer — the happy path", () => {
  it("QUEUED → UPLOADING → UPLOADED → PROCESSING → READY, never skipping 'processing'", () => {
    let s = run([], { type: "enqueue", items: [item("a")] })
    expect(byId(s, "a").phase).toBe("QUEUED")
    s = run(s, { type: "start", id: "a" }, { type: "progress", id: "a", loadedBytes: 400 })
    expect(byId(s, "a")).toMatchObject({ phase: "UPLOADING", loadedBytes: 400 })
    expect(uploadStatusText(byId(s, "a"))).toBe("Uploading… 40%")
    s = run(s, { type: "session", id: "a", sessionId: "s1", assetId: "asset-1", versionNumber: 1 }, { type: "uploaded", id: "a" })
    expect(byId(s, "a")).toMatchObject({ phase: "UPLOADED", loadedBytes: 1000, sessionId: "s1", assetId: "asset-1" })
    expect(uploadStatusText(byId(s, "a"))).not.toMatch(/ready/i)
    s = run(s, { type: "processing", id: "a" })
    expect(uploadStatusText(byId(s, "a"))).toBe("Processing — preview not ready yet")
    s = run(s, { type: "ready", id: "a" })
    expect(byId(s, "a").phase).toBe("READY")
  })

  it("an image can go straight from uploaded to ready", () => {
    const s = run([item("a")], { type: "start", id: "a" }, { type: "uploaded", id: "a" }, { type: "ready", id: "a" })
    expect(byId(s, "a").phase).toBe("READY")
  })

  it("a session learnt early (before the bytes) keeps what it learns later", () => {
    const s = run(
      [item("a")],
      { type: "start", id: "a" },
      { type: "session", id: "a", sessionId: "s1" },
      { type: "session", id: "a", sessionId: "s1", assetId: "x", versionNumber: 3 }
    )
    expect(byId(s, "a")).toMatchObject({ sessionId: "s1", assetId: "x", versionNumber: 3 })
  })
})

describe("uploadQueueReducer — failures and retry", () => {
  it("an upload failure is retryable and Retry keeps the same Idempotency-Key", () => {
    let s = run([item("a")], { type: "start", id: "a" }, { type: "session", id: "a", sessionId: "s1" })
    s = run(s, { type: "failUpload", id: "a", error: "Network error while uploading." })
    expect(byId(s, "a")).toMatchObject({ phase: "FAILED_UPLOAD", error: "Network error while uploading." })
    s = run(s, { type: "retry", id: "a" })
    expect(byId(s, "a")).toMatchObject({ phase: "QUEUED", idempotencyKey: "key-a", sessionId: "s1", error: null })
  })

  it("a retry that must start over gets a new key and forgets the old session", () => {
    const s = run(
      [item("a")],
      { type: "start", id: "a" },
      { type: "session", id: "a", sessionId: "s1" },
      { type: "failUpload", id: "a", error: "x" },
      { type: "retry", id: "a", idempotencyKey: "fresh" }
    )
    expect(byId(s, "a")).toMatchObject({ phase: "QUEUED", idempotencyKey: "fresh", sessionId: null })
  })

  it("'already received' moves a failed item on to processing without sending it again", () => {
    const s = run([item("a")], { type: "start", id: "a" }, { type: "failUpload", id: "a", error: "x" }, { type: "received", id: "a" })
    expect(byId(s, "a")).toMatchObject({ phase: "UPLOADED", error: null, loadedBytes: 1000 })
  })

  it("a processing failure is terminal: no retry, it says to upload a new version", () => {
    let s = run([item("a")], { type: "start", id: "a" }, { type: "uploaded", id: "a" }, { type: "processing", id: "a" })
    s = run(s, { type: "failProcessing", id: "a", error: "Couldn't process this file — upload a new version." })
    expect(byId(s, "a").phase).toBe("FAILED_PROCESSING")
    expect(run(s, { type: "retry", id: "a" })).toBe(s)
  })

  it("one failure never touches the other files", () => {
    let s = run([item("a"), item("b"), item("c")], { type: "start", id: "a" }, { type: "start", id: "b" })
    s = run(s, { type: "uploaded", id: "a" }, { type: "failUpload", id: "b", error: "x" })
    expect(s.map((u) => u.phase)).toEqual(["UPLOADED", "FAILED_UPLOAD", "QUEUED"])
    s = run(s, { type: "dismiss", id: "b" })
    expect(s.map((u) => u.id)).toEqual(["a", "c"])
  })

  it("ignores transitions that make no sense — the same array comes back", () => {
    const s = [item("a")]
    expect(run(s, { type: "uploaded", id: "a" })).toBe(s)
    expect(run(s, { type: "ready", id: "a" })).toBe(s)
    expect(run(s, { type: "progress", id: "a", loadedBytes: 5 })).toBe(s)
    expect(run(s, { type: "start", id: "missing" })).toBe(s)
    expect(run(s, { type: "dismiss", id: "missing" })).toBe(s)
  })

  it("cancel stops a queued or uploading file; a finished one can't be cancelled", () => {
    let s = run([item("a"), item("b")], { type: "start", id: "a" }, { type: "cancel", id: "a" }, { type: "cancel", id: "b" })
    expect(s.map((u) => u.phase)).toEqual(["CANCELLED", "CANCELLED"])
    s = run([item("c")], { type: "start", id: "c" }, { type: "uploaded", id: "c" })
    expect(run(s, { type: "cancel", id: "c" })).toBe(s)
  })
})

describe("explicit intent — new file vs new version", () => {
  it("a same-named file in the folder pauses the upload until the user chooses", () => {
    const paused = item("a", { conflict: { id: "asset-9", name: "cut.mp4" } })
    expect(paused.phase).toBe("NEEDS_CHOICE")
    expect(nextToStart([paused], 3)).toEqual([])

    const asNew = run([paused], { type: "choose", id: "a", choice: "NEW_ASSET" })
    expect(byId(asNew, "a")).toMatchObject({ phase: "QUEUED", intent: "NEW_ASSET", targetAssetId: null })

    const asVersion = run([paused], { type: "choose", id: "a", choice: "NEW_VERSION" })
    expect(byId(asVersion, "a")).toMatchObject({
      phase: "QUEUED",
      intent: "NEW_VERSION",
      targetAssetId: "asset-9",
      targetAssetName: "cut.mp4",
    })
  })

  it("a drop on a file card is a NEW_VERSION of that file from the start", () => {
    const dropped = item("a", { intent: "NEW_VERSION", targetAsset: { id: "asset-1", name: "Logo.mp4" } })
    expect(dropped).toMatchObject({ phase: "QUEUED", intent: "NEW_VERSION", targetAssetId: "asset-1" })
    expect(uploadStatusText(dropped)).toBe("Waiting — new version of “Logo.mp4”")
  })
})

describe("nextToStart", () => {
  it("starts at most the parallel limit", () => {
    const s = [item("a"), item("b"), item("c"), item("d")]
    expect(nextToStart(s, 3).map((u) => u.id)).toEqual(["a", "b", "c"])
    const oneRunning = run(s, { type: "start", id: "a" })
    expect(nextToStart(oneRunning, 3).map((u) => u.id)).toEqual(["b", "c"])
  })

  it("never runs two files with the same name for the same folder side by side", () => {
    const s = [item("a", { name: "cut.mp4" }), item("b", { name: "CUT.mp4" }), item("c", { name: "other.mp4" })]
    expect(nextToStart(s, 3).map((u) => u.id)).toEqual(["a", "c"])
    const sameNameOtherFolder = [item("a", { name: "cut.mp4" }), item("b", { name: "cut.mp4", targetFolderId: "folder-b" })]
    expect(nextToStart(sameNameOtherFolder, 3).map((u) => u.id)).toEqual(["a", "b"])
  })
})

describe("server status → queue", () => {
  const status = (overrides: Partial<UploadStatusResponse>): UploadStatusResponse =>
    ({
      uploadSessionId: "s1",
      assetId: "a1",
      versionId: "v1",
      versionNumber: 1,
      fileName: "cut.mp4",
      mediaKind: "VIDEO",
      sizeBytes: 1000,
      pipelineStatus: "UPLOADING",
      reviewState: "DRAFT",
      errorMessage: null,
      uploadedAt: null,
      readyAt: null,
      expiresAt: "2026-10-15T00:00:00",
      completedAt: null,
      abortedAt: null,
      ...overrides,
    }) as UploadStatusResponse

  it("maps the pipeline to the queue's phases", () => {
    expect(phaseFromPipeline("UPLOADING")).toBeNull()
    expect(phaseFromPipeline("UPLOADED")).toBe("PROCESSING")
    expect(phaseFromPipeline("PROCESSING")).toBe("PROCESSING")
    expect(phaseFromPipeline("READY")).toBe("READY")
    expect(phaseFromPipeline("FAILED")).toBe("FAILED_PROCESSING")
  })

  it("retry plan: lost answer → already received; open session → resume; closed → restart", () => {
    expect(retryPlan(status({ completedAt: "2026-10-14T10:00:00", pipelineStatus: "PROCESSING" }))).toBe("ALREADY_RECEIVED")
    expect(retryPlan(status({ pipelineStatus: "READY" }))).toBe("ALREADY_RECEIVED")
    expect(retryPlan(status({}))).toBe("RESUME")
    expect(retryPlan(null)).toBe("RESUME")
    expect(retryPlan(status({ abortedAt: "2026-10-14T10:00:00", pipelineStatus: "FAILED" }))).toBe("RESTART")
  })
})

describe("createUploadRuntime", () => {
  it("applies actions and reports no-ops as null", () => {
    const runtime = createUploadRuntime()
    expect(runtime.apply({ type: "enqueue", items: [item("a")] })).toHaveLength(1)
    expect(runtime.apply({ type: "uploaded", id: "a" })).toBeNull()
    expect(runtime.items()[0].phase).toBe("QUEUED")
    runtime.setJob("a", { file: new File(["x"], "a.mp4"), workspaceId: "ws" })
    expect(runtime.job("a")?.workspaceId).toBe("ws")
    runtime.dropJob("a")
    expect(runtime.job("a")).toBeUndefined()
  })
})
