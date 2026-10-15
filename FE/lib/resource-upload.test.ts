import { afterEach, describe, expect, it, vi } from "vitest"
import { uploadResourceFile } from "./resource-upload"
import { completeResourceFile, initiateResourceFile } from "./api/task-resources"
vi.mock("./api/task-resources", () => ({ initiateResourceFile: vi.fn(), completeResourceFile: vi.fn() }))
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.mocked(initiateResourceFile).mockReset(); vi.mocked(completeResourceFile).mockReset() })
const info = { id: "file-1", fileName: "brief.pdf", sizeBytes: 6, contentType: "application/pdf" }
const ticket = { id: "file-1", putUrl: "https://storage.test/stage", parts: [], partSizeBytes: 2, contentType: "application/pdf", status: "PENDING" as const, expiresAt: "2026-10-15T10:00:00" }
describe("resource upload", () => {
  it("keeps the caller's idempotency key and reuses a completed upload without uploading again", async () => {
    vi.mocked(initiateResourceFile).mockResolvedValue({ data: { ...ticket, status: "READY" }, code: 200, message: "ok" })
    vi.mocked(completeResourceFile).mockResolvedValue({ data: info, code: 200, message: "ok" })
    const file = new File(["abcdef"], "brief.pdf", { type: "application/pdf" })
    expect(await uploadResourceFile({ file, workspaceId: "ws", idempotencyKey: "retry-key" })).toEqual(info)
    expect(initiateResourceFile).toHaveBeenCalledWith("ws", file, "retry-key", undefined)
    expect(completeResourceFile).toHaveBeenCalledWith("file-1", [])
  })
  it("sends multipart slices directly to storage and completes with their ordered receipts", async () => {
    const sent: number[] = []
    class Xhr {
      status = 200
      upload = { onprogress: null as ((e: ProgressEvent) => void) | null }
      onload: (() => void) | null = null
      open() {} setRequestHeader() {} abort() {}
      getResponseHeader() { return `etag-${sent.length}` }
      send(bytes: Blob) { sent.push(bytes.size); queueMicrotask(() => this.onload?.()) }
    }
    vi.stubGlobal("XMLHttpRequest", Xhr)
    vi.mocked(initiateResourceFile).mockResolvedValue({ data: { ...ticket, putUrl: null, parts: [1, 2, 3].map(partNumber => ({ partNumber, url: `https://storage.test/${partNumber}` })) }, code: 200, message: "ok" })
    vi.mocked(completeResourceFile).mockResolvedValue({ data: info, code: 200, message: "ok" })
    await uploadResourceFile({ file: new File(["abcdef"], "brief.pdf"), workspaceId: "ws", taskId: "task", idempotencyKey: "key" })
    expect(sent).toEqual([2, 2, 2])
    expect(completeResourceFile).toHaveBeenCalledWith("file-1", [{ partNumber: 1, etag: "etag-1" }, { partNumber: 2, etag: "etag-2" }, { partNumber: 3, etag: "etag-3" }])
  })
  it("does not call complete after storage rejects the upload", async () => {
    class Xhr {
      status = 500; upload = {}; onload: (() => void) | null = null
      open() {} setRequestHeader() {} abort() {}
      send() { queueMicrotask(() => this.onload?.()) }
    }
    vi.stubGlobal("XMLHttpRequest", Xhr)
    vi.mocked(initiateResourceFile).mockResolvedValue({ data: ticket, code: 200, message: "ok" })
    await expect(uploadResourceFile({ file: new File(["abcdef"], "brief.pdf"), workspaceId: "ws", idempotencyKey: "key" })).rejects.toThrow("Upload failed")
    expect(completeResourceFile).not.toHaveBeenCalled()
  })
})
