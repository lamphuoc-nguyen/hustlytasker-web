import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ApiError } from "@/lib/api/client"
import type { ClientBriefResponse } from "@/lib/api/types"
import { BriefAutosave, clearBriefDrafts } from "./brief-autosave"

const brief = (text: string | null, revision: number): ClientBriefResponse => ({ clientId: 1, brief: text, revision, updatedAt: null, updatedById: null })
const deferred = <T>() => { let resolve!: (value: T) => void; const promise = new Promise<T>((done) => { resolve = done }); return { promise, resolve } }

describe("Brief autosave", () => {
  beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear() })
  afterEach(() => { vi.useRealTimers() })

  it("debounces typing and saves the latest draft", async () => {
    const save = vi.fn().mockResolvedValue(brief("latest", 1))
    const writer = new BriefAutosave(brief(null, 0), save, vi.fn(), "a")
    writer.edit("first"); await vi.advanceTimersByTimeAsync(1000); writer.edit("latest")
    await vi.advanceTimersByTimeAsync(1199); expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledExactlyOnceWith("latest", 0, false)
    expect(writer.snapshot().status).toBe("saved")
    expect(sessionStorage.getItem("a")).toBeNull()
  })

  it("serializes rapid saves and never replaces a newer draft with an older response", async () => {
    const first = deferred<ClientBriefResponse>(); const second = deferred<ClientBriefResponse>()
    const save = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const writer = new BriefAutosave(brief(null, 0), save, vi.fn(), "a")
    writer.edit("first"); const pending = writer.flush(); writer.edit("latest"); void writer.flush()
    expect(save).toHaveBeenCalledTimes(1)
    first.resolve(brief("first", 1)); await Promise.resolve(); await Promise.resolve()
    expect(writer.snapshot().draft).toBe("latest")
    expect(save).toHaveBeenLastCalledWith("latest", 1, false)
    second.resolve(brief("latest", 2)); await pending
    expect(writer.snapshot()).toMatchObject({ draft: "latest", status: "saved" })
  })

  it("retains the draft on errors and retries using the same revision", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(brief("mine", 4))
    const writer = new BriefAutosave(brief("old", 3), save, vi.fn(), "a")
    writer.edit("mine"); await writer.flush()
    expect(writer.snapshot()).toMatchObject({ draft: "mine", status: "error" })
    expect(JSON.parse(sessionStorage.getItem("a")!)).toEqual({ draft: "mine", revision: 3 })
    await writer.flush(); expect(save).toHaveBeenLastCalledWith("mine", 3, false)
  })

  it("never retries a conflict automatically and Keep mine uses the returned revision", async () => {
    const save = vi.fn().mockRejectedValueOnce(new ApiError(409, "conflict", 1616, brief("theirs", 8)))
      .mockResolvedValueOnce(brief("mine", 9))
    const writer = new BriefAutosave(brief("old", 7), save, vi.fn(), "a")
    writer.edit("mine"); await writer.flush(); await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1); expect(writer.snapshot().status).toBe("conflict")
    writer.resolveConflict(true); await writer.flush()
    expect(save).toHaveBeenLastCalledWith("mine", 8, false)
    expect(writer.snapshot().draft).toBe("mine")
  })

  it("Use theirs replaces the draft without writing and clears recovery storage", async () => {
    const save = vi.fn().mockRejectedValue(new ApiError(409, "conflict", 1616, brief("theirs", 8)))
    const writer = new BriefAutosave(brief("old", 7), save, vi.fn(), "a")
    writer.edit("mine"); await writer.flush(); writer.resolveConflict(false)
    expect(save).toHaveBeenCalledTimes(1)
    expect(writer.snapshot()).toMatchObject({ draft: "theirs", status: "saved", conflict: null })
    expect(sessionStorage.getItem("a")).toBeNull()
  })

  it("restores a stale draft as a conflict and keeps it when permission is revoked", async () => {
    sessionStorage.setItem("a", JSON.stringify({ draft: "recovered", revision: 1 }))
    const save = vi.fn(); const writer = new BriefAutosave(brief("newer", 2), save, vi.fn(), "a")
    writer.restore(); expect(writer.snapshot().status).toBe("conflict")
    writer.setAllowed(false); writer.resolveConflict(true); await writer.flush(true)
    expect(save).not.toHaveBeenCalled(); expect(writer.snapshot().draft).toBe("recovered")
  })

  it("flushes on leaving with keepalive and keeps drafts separated by workspace", async () => {
    const save = vi.fn().mockResolvedValue(brief("one", 1))
    const writer = new BriefAutosave(brief(null, 0), save, vi.fn(), "workspace-one")
    writer.edit("one")
    const other = new BriefAutosave(brief("two", 0), vi.fn(), vi.fn(), "workspace-two")
    other.restore(); expect(other.snapshot().draft).toBe("two")
    await writer.flush(true); expect(save).toHaveBeenCalledWith("one", 0, true)
  })
  it("keeps the original base revision when a newer brief arrives before saving", async () => {
    const save = vi.fn()
    const writer = new BriefAutosave(brief("old", 1), save, vi.fn(), "a")
    writer.edit("mine"); writer.receive(brief("theirs", 2)); writer.dispose()
    expect(JSON.parse(sessionStorage.getItem("a")!)).toEqual({ draft: "mine", revision: 1 })
    const restored = new BriefAutosave(brief("theirs", 2), save, vi.fn(), "a")
    restored.restore(); await restored.flush()
    expect(restored.snapshot().status).toBe("conflict")
    expect(save).not.toHaveBeenCalled()
  })

  it("does not publish an old workspace response after its editor is unmounted", async () => {
    const response = deferred<ClientBriefResponse>(); const publish = vi.fn()
    const writer = new BriefAutosave(brief(null, 0), () => response.promise, publish, "a")
    writer.edit("mine"); const pending = writer.flush(true); writer.dispose()
    response.resolve(brief("mine", 1)); await pending
    expect(publish).not.toHaveBeenCalled()
    expect(sessionStorage.getItem("a")).toBeNull()
  })

  it("explicit logout deletes only that user's brief drafts", () => {
    sessionStorage.setItem("ht:brief:one:ws:1", "mine")
    sessionStorage.setItem("ht:brief:two:ws:1", "theirs")
    clearBriefDrafts("one")
    expect(sessionStorage.getItem("ht:brief:one:ws:1")).toBeNull()
    expect(sessionStorage.getItem("ht:brief:two:ws:1")).toBe("theirs")
  })
})
